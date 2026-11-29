import { connectDatabase, db } from "../prisma/db.ts";

/**
 * Claims the organization's one-time free trial. The trial may be
 * consumed exactly once ever per organization; Organization.
 * trialConsumedAt is the authoritative, never-cleared marker.
 *
 * The claim is a single conditional UPDATE — `WHERE id = ? AND
 * trialConsumedAt IS NULL` — so concurrent checkout attempts race
 * safely: exactly one caller receives the updated row, every other
 * caller gets null and must resolve the no-trial price instead.
 *
 * Returns true when this call consumed the trial, false when the
 * organization already consumed it (or does not exist).
 */
export async function claimOrganizationTrial(
  organizationId: string,
): Promise<boolean> {
  await connectDatabase();
  const claimed = await db.orm.public.Organization.where({
    id: organizationId,
    trialConsumedAt: null,
  }).update({ trialConsumedAt: new Date() });
  return claimed !== null;
}

/**
 * Defense-in-depth marker for provider webhook sync: when a
 * subscription arrives in TRIAL status for an organization that has
 * no consumption marker (e.g. a trial created outside self-serve
 * checkout), record it. Never clears an existing marker.
 */
export async function markOrganizationTrialConsumed(
  organizationId: string,
): Promise<void> {
  await connectDatabase();
  await db.orm.public.Organization.where({
    id: organizationId,
    trialConsumedAt: null,
  }).update({ trialConsumedAt: new Date() });
}
