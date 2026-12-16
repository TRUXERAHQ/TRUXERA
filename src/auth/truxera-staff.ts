/**
 * TRUXERA internal staff authorization boundary.
 *
 * Internal staff are identified exclusively by an exact email match against
 * the TRUXERA_STAFF_EMAILS environment allowlist (comma-separated). This is
 * deliberately separate from organization membership roles: a customer
 * OWNER/ADMIN is NOT TRUXERA staff, and staff status is never derived from
 * client input, JWT claims, or org roles.
 *
 * This module is intentionally free of next/* and "@/" imports so it stays
 * importable by the node:test suite; callers inject a session getter in
 * tests. The allowlist is never returned to the browser — only the resolved
 * staff identity ({ userId, email }) leaves this boundary.
 */

export const TRUXERA_STAFF_EMAILS_ENV = "TRUXERA_STAFF_EMAILS";

export type TruxeraStaffUser = {
  userId: string;
  email: string;
};

export type TruxeraStaffAccess =
  | { ok: true; staff: TruxeraStaffUser }
  | { ok: false; reason: "unauthenticated" | "not_staff" };

export type TruxeraStaffSession = {
  user?: { id?: unknown; email?: unknown } | null;
} | null;

/**
 * Parses the raw TRUXERA_STAFF_EMAILS value into normalized emails.
 * Comparison is exact after trimming and lowercasing; empty entries and
 * duplicates are dropped. Missing/empty config yields an empty list, which
 * fails closed (nobody is staff).
 */
export function parseTruxeraStaffEmails(
  raw: string | null | undefined,
): string[] {
  if (!raw) return [];
  const emails = new Set<string>();
  for (const part of raw.split(",")) {
    const normalized = part.trim().toLowerCase();
    if (normalized) emails.add(normalized);
  }
  return [...emails];
}

export function getTruxeraStaffEmails(): string[] {
  return parseTruxeraStaffEmails(process.env[TRUXERA_STAFF_EMAILS_ENV]);
}

export function isTruxeraStaffEmail(
  email: string | null | undefined,
  staffEmails: readonly string[] = getTruxeraStaffEmails(),
): boolean {
  const normalized =
    typeof email === "string" ? email.trim().toLowerCase() : "";
  return normalized.length > 0 && staffEmails.includes(normalized);
}

async function defaultSession(): Promise<TruxeraStaffSession> {
  const { auth } = await import("@/auth");
  return (await auth()) as TruxeraStaffSession;
}

/**
 * Resolves the current session against the staff allowlist without throwing.
 * Route handlers and server actions can map `reason` to an HTTP 403 or an
 * action error; page guards should use requireTruxeraStaff() instead.
 */
export async function resolveTruxeraStaffAccess(
  getSession: () => Promise<TruxeraStaffSession> = defaultSession,
): Promise<TruxeraStaffAccess> {
  const session = await getSession();
  const userId = session?.user?.id;
  if (typeof userId !== "string" || userId.length === 0) {
    return { ok: false, reason: "unauthenticated" };
  }
  const rawEmail = session?.user?.email;
  const email = typeof rawEmail === "string" ? rawEmail.trim() : "";
  if (!email || !isTruxeraStaffEmail(email)) {
    return { ok: false, reason: "not_staff" };
  }
  return { ok: true, staff: { userId, email } };
}

/**
 * True only when the current session resolves as TRUXERA staff AND its user
 * id equals the given acting user id. Used to scope staff-only bypasses to
 * the authenticated actor — a staff session can never vouch for a different
 * userId. Fails closed.
 */
export async function isTruxeraStaffUserId(
  userId: string,
  getSession: () => Promise<TruxeraStaffSession> = defaultSession,
): Promise<boolean> {
  const access = await resolveTruxeraStaffAccess(getSession);
  return access.ok && access.staff.userId === userId;
}
