import type { Paddle } from "@paddle/paddle-node-sdk";
import { findLivePaddleSubscriptionsForOrganization } from "./subscription.ts";
import { syncPaddleSubscription } from "./sync.ts";

export type PaddleBillingReconcileResult =
  | { status: "error" }
  | { status: "none" }
  | { status: "synced"; subscriptionIds: string[] };

/**
 * Reconciles Paddle-side subscription state into the local
 * BillingSubscription row for an organization. Used on the billing
 * page and inside checkout so the post-checkout webhook-delay window
 * cannot expose a fresh checkout CTA or permit a duplicate
 * subscription.
 *
 * - "synced": at least one live Paddle subscription was found and
 *   written through the normal sync path (same mapping webhooks use).
 * - "none": Paddle verified there is no live subscription for the org.
 * - "error": the Paddle lookup or sync failed — callers MUST fail
 *   closed (no checkout CTA, no new transaction).
 */
export async function reconcilePaddleOrganizationBilling(input: {
  paddle: Paddle;
  organizationId: string;
}): Promise<PaddleBillingReconcileResult> {
  const lookup = await findLivePaddleSubscriptionsForOrganization(
    input.paddle,
    input.organizationId,
  );
  if (!lookup.ok) return { status: "error" };
  if (lookup.subscriptions.length === 0) return { status: "none" };

  const subscriptionIds: string[] = [];
  for (const subscription of lookup.subscriptions) {
    const result = await syncPaddleSubscription(subscription);
    if (!result.ok) return { status: "error" };
    subscriptionIds.push(subscription.id);
  }
  return { status: "synced", subscriptionIds };
}
