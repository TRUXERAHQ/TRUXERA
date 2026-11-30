import { connectDatabase, db } from "../prisma/db";
import {
  operationalMutationDenial,
  organizationHasOperationalAccess,
  subscriptionAllowsOperationalMutations,
  type BillingSubscriptionRecord,
  type OperationalMutationDenial,
} from "./billing";

export type OperationalAccess = {
  /** Page-level gate: may the org reach operational surfaces at all? */
  allowed: boolean;
  /** Action-level gate: may the org execute operational mutations? */
  canMutate: boolean;
  /** True only when the sole blocker is a provider-managed read-only trial. */
  trialReadOnly: boolean;
};

/**
 * Loads the org's subscription row once and evaluates both gates.
 * `allowed` preserves the existing page-gate semantics; `canMutate`
 * additionally excludes provider-managed trials, which are read-only.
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
    trialReadOnly:
      operationalMutationDenial({
        createdAt: input.organizationCreatedAt,
        subscription,
      }) === "TRIAL_READ_ONLY",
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
  return (await getOperationalAccess(input)).allowed;
}

/** User-safe denial messages for operational mutations. */
export function operationalMutationErrorMessage(
  denial: OperationalMutationDenial,
): string {
  if (denial === "TRIAL_READ_ONLY") {
    return "TRUXERA is in read-only mode during your free trial. Activate a paid plan to make operational changes.";
  }
  return "Your organization does not have an active subscription. Activate a plan to make operational changes.";
}
