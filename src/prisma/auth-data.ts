import { connectDatabase, db } from "./db";

type AuthProviderAccount = {
  provider?: string | null;
  providerAccountId?: string | null;
} | null;

function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  while (current && typeof current === "object") {
    const candidate = current as { sqlState?: string; code?: string; cause?: unknown };
    if (candidate.sqlState === "23505" || candidate.code === "23505") {
      return true;
    }
    current = candidate.cause;
  }
  return false;
}

/**
 * Persists the authenticated user and their stable provider identity.
 * User is keyed by email (mutable, sign-in lookup only). UserIdentity
 * binds the immutable provider + providerAccountId (e.g. Google `sub`)
 * to the user — this is the durable anti-abuse anchor for trial
 * eligibility. If the same provider identity signs in under a changed
 * email, the identity row is re-pointed to the newest user record.
 */
export async function persistAuthenticatedUser(
  email: string,
  name: string,
  account?: AuthProviderAccount,
) {
  await connectDatabase();

  const normalizedEmail = email.trim().toLowerCase();

  const user = await db.orm.public.User.select("id", "email", "name").upsert({
    create: {
      email: normalizedEmail,
      name: name.trim() || normalizedEmail,
    },
    update: {
      name: name.trim() || normalizedEmail,
    },
    conflictOn: { email: normalizedEmail },
  });

  const provider = account?.provider;
  const providerAccountId = account?.providerAccountId;
  if (provider && providerAccountId) {
    const existing = await db.orm.public.UserIdentity.where({
      provider,
      providerAccountId,
    }).first();
    if (existing) {
      if (existing.userId !== user.id) {
        await db.orm.public.UserIdentity.where({ id: existing.id }).update({
          userId: user.id,
        });
      }
    } else {
      try {
        await db.orm.public.UserIdentity.create({
          userId: user.id,
          provider,
          providerAccountId,
        });
      } catch (error) {
        // Concurrent first sign-in — the identity now exists; re-point
        // it to this user if it landed on a different record.
        if (!isUniqueViolation(error)) throw error;
        const raced = await db.orm.public.UserIdentity.where({
          provider,
          providerAccountId,
        }).first();
        if (raced && raced.userId !== user.id) {
          await db.orm.public.UserIdentity.where({ id: raced.id }).update({
            userId: user.id,
          });
        }
      }
    }
  }

  return user;
}

/**
 * Lightweight account-status lookup for session enforcement. Returns the
 * stored UserStatus string, or null when the user no longer exists.
 */
export async function getUserStatusForAuth(userId: string) {
  if (!userId) return null;
  await connectDatabase();
  const user = await db.orm.public.User.where({ id: userId })
    .select("status")
    .first();
  return user?.status ?? null;
}
