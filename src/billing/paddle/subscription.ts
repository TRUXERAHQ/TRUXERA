import type { Paddle } from "@paddle/paddle-node-sdk";
import type { BillingInterval } from "../billing.ts";

/**
 * Reads the billing interval of an existing Paddle subscription.
 * TRUXERA does not persist interval locally; the Paddle subscription's
 * billing_cycle is the authoritative source. Returns null when the
 * interval cannot be determined — callers must treat null as "unknown"
 * and degrade gracefully, never guess.
 */
export async function getPaddleSubscriptionInterval(
  paddle: Paddle,
  subscriptionId: string,
): Promise<BillingInterval | null> {
  try {
    const subscription = await paddle.subscriptions.get(subscriptionId);
    const interval = subscription.billingCycle?.interval;
    if (interval === "month") return "MONTHLY";
    if (interval === "year") return "ANNUAL";
    return null;
  } catch {
    return null;
  }
}

export type PaddleSubscriptionManagementUrls = {
  /** Paddle-hosted page to update the saved payment method. */
  updatePaymentMethod: string | null;
  /** Paddle-hosted page that cancels the subscription. */
  cancel: string | null;
  /** Paddle-hosted subscription details page. */
  viewSubscription: string | null;
};

/**
 * Generates Paddle-hosted management URLs for a subscription via an
 * authenticated customer portal session. Portal sessions are created
 * server-side with the Paddle API key and scoped to the subscription,
 * so the returned links carry a temporary token that signs the
 * already-authenticated TRUXERA user in — no Paddle email login or
 * confirmation step is required. Sessions are temporary and must not
 * be cached; a fresh session is created on every billing page load.
 * Returns null on any API failure so the UI can hide the management
 * actions rather than render broken links.
 */
export async function getPaddleSubscriptionManagement(
  paddle: Paddle,
  customerId: string | null,
  subscriptionId: string,
): Promise<PaddleSubscriptionManagementUrls | null> {
  try {
    if (!customerId) return null;
    const session = await paddle.customerPortalSessions.create(
      customerId,
      [subscriptionId],
    );
    const entry =
      session.urls.subscriptions.find((url) => url.id === subscriptionId) ??
      session.urls.subscriptions[0];
    if (!entry) return null;
    return {
      updatePaymentMethod: entry.updateSubscriptionPaymentMethod ?? null,
      cancel: entry.cancelSubscription ?? null,
      viewSubscription: entry.viewSubscription ?? null,
    };
  } catch {
    return null;
  }
}
