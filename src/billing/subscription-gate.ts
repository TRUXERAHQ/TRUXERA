import { connectDatabase, db } from "../prisma/db";
import { resolveTruxeraStaffAccess } from "../auth/truxera-staff";
import {
  operationalMutationDenial,
  organizationHasOperationalAccess,
  resolveOperationalAccessForUser,
  subscriptionAllowsOperationalMutations,
  type BillingSubscriptionRecord,
  type OperationalMutationDenial,
} from "./billing";

export type OperationalAccess = {
  /** Page-level gate: may the org reach operational surfaces at all? */
  allowed: boolean;
  /** Action-level gate: may the org execute TRUXERA-internal mutations?
   *  Provider-managed trials pass — internal mutations are allowed
   *  during trial; only CANCELED/PAUSED/no-access are denied. */
  canMutate: boolean;
};

/**
 * Loads the org's subscription row once and evaluates both gates.
 * `allowed` preserves the existing page-gate semantics; `canMutate`
 * applies the same rule at the action layer so direct server-action
 * invocation cannot bypass it.
 */
export async function getOperationalAccess(input: {
  organizationId: string;
  organizationCreatedAt: Date | string | null | undefined;
}): Promise<OperationalAccess> {
  await connectDatabase();
  const subscription = (await db.orm.public.BillingSubscription.where({
    organizationId: input.organizationId,
  }).first()) as unknown as BillingSubscriptionRecord | null;

  return {
    allowed: organizationHasOperationalAccess({
      createdAt: input.organizationCreatedAt,
      subscription,
    }),
    canMutate: subscriptionAllowsOperationalMutations({
      createdAt: input.organizationCreatedAt,
      subscription,
    }),
  };
}

/**
 * Loads the org's subscription row and evaluates the mandatory
 * subscription gate. Returns true when operational access is allowed.
 */
export async function checkOperationalAccess(input: {
  organizationId: string;
  organizationCreatedAt: Date | string | null | undefined;
}): Promise<boolean> {
  const staffAccess = await resolveTruxeraStaffAccess();
  const organizationAllowed = staffAccess.ok
    ? false
    : (await getOperationalAccess(input)).allowed;
  return resolveOperationalAccessForUser({
    isTruxeraStaff: staffAccess.ok,
    organizationAllowed,
  });
}

/** User-safe denial message for blocked operational mutations. */
export function operationalMutationErrorMessage(
  _denial: OperationalMutationDenial,
): string {
  return "Your organization does not have an active subscription. Activate a plan to make operational changes.";
}
