import { connectDatabase, db } from "../prisma/db.ts";

/**
 * One-time free-trial enforcement.
 *
 * TrialClaim rows are immutable consumption records — one row per
 * scope: organization, TRUXERA user, or authenticated provider
 * identity (e.g. Google `sub` via UserIdentity). Unique constraints on
 * each scope make claims race-safe: two concurrent checkout attempts
 * cannot both insert the same scope.
 *
 * Email is never an identity key — it is mutable. The stable Google
 * providerAccountId is bound at sign-in (auth-data.ts) and claimed
 * here, so changing Gmail addresses cannot mint a second trial where
 * the same Google identity is linked.
 */

export type TrialIdentity = {
  provider: string;
  providerAccountId: string;
};

async function userTrialIdentities(userId: string): Promise<TrialIdentity[]> {
  const rows = await db.orm.public.UserIdentity.where({ userId }).all();
  return rows.map((row) => ({
    provider: row.provider,
    providerAccountId: row.providerAccountId,
  }));
}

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
 * True when any trial claim exists for the organization, the user, or
 * any provider identity linked to the user.
 */
export async function hasConsumedTrial(input: {
  organizationId?: string | null;
  userId?: string | null;
}): Promise<boolean> {
  await connectDatabase();

  if (input.organizationId) {
    const orgClaim = await db.orm.public.TrialClaim.where({
      organizationId: input.organizationId,
    }).first();
    if (orgClaim) return true;
  }

  if (input.userId) {
    const userClaim = await db.orm.public.TrialClaim.where({
      userId: input.userId,
    }).first();
    if (userClaim) return true;

    for (const identity of await userTrialIdentities(input.userId)) {
      const identityClaim = await db.orm.public.TrialClaim.where({
        provider: identity.provider,
        providerAccountId: identity.providerAccountId,
      }).first();
      if (identityClaim) return true;
    }
  }

  return false;
}

/**
 * Claims the one-time trial for checkout. Checks every known scope
 * (organization, user, linked provider identities), then inserts one
 * immutable TrialClaim row per scope inside a transaction. Unique
 * constraints make concurrent attempts safe — a lost race surfaces as
 * a unique violation and returns false, so the caller resolves the
 * no-trial price instead of erroring.
 *
 * The claim is consumed even if the subsequent Paddle checkout fails
 * or is abandoned — the conservative anti-abuse choice: a trial is
 * claimed when checkout is initiated, not when Paddle activates it.
 * Paddle-side TRIAL webhook sync backstops any path that bypasses
 * this claim.
 */
export async function claimTrialForCheckout(input: {
  organizationId: string;
  userId: string;
}): Promise<boolean> {
  await connectDatabase();

  if (await hasConsumedTrial(input)) return false;

  const identities = await userTrialIdentities(input.userId);

  try {
    await db.transaction(async (tx) => {
      await tx.orm.public.TrialClaim.create({
        organizationId: input.organizationId,
      });
      await tx.orm.public.TrialClaim.create({ userId: input.userId });
      for (const identity of identities) {
        await tx.orm.public.TrialClaim.create({
          provider: identity.provider,
          providerAccountId: identity.providerAccountId,
        });
      }
    });
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

/**
 * Defense-in-depth for provider webhook sync: records that the
 * organization consumed a trial even when the trial did not originate
 * from self-serve checkout. Idempotent — an existing org claim is left
 * untouched, and claims are never reset.
 */
export async function markOrganizationTrialConsumed(
  organizationId: string,
): Promise<void> {
  await connectDatabase();

  const existing = await db.orm.public.TrialClaim.where({
    organizationId,
  }).first();
  if (existing) return;

  try {
    await db.orm.public.TrialClaim.create({ organizationId });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
}
