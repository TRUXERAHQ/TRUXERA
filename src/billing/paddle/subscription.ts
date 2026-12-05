import type { Paddle } from "@paddle/paddle-node-sdk";
import type { BillingInterval } from "../billing.ts";
import type { PaddleSubscriptionSyncInput } from "./sync.ts";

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

/**
 * Paddle subscription statuses that still represent a live billing
 * relationship. A new checkout must never be created alongside one —
 * TRIALING and ACTIVE are the expected post-checkout states, while
 * PAST_DUE and PAUSED are still billable subscriptions. CANCELED is
 * deliberately excluded so a canceled customer can subscribe again.
 */
const LIVE_SUBSCRIPTION_STATUSES = [
  "active",
  "past_due",
  "paused",
  "trialing",
] as const;

/** Upper bound on subscriptions scanned per lookup — fail-safe, not a page limit. */
const MAX_SUBSCRIPTIONS_SCANNED = 1000;

export type PaddleSubscriptionLookup =
  | { ok: true; subscriptions: PaddleSubscriptionSyncInput[] }
  | { ok: false };

function subscriptionCustomDataOrganizationId(
  customData: unknown,
): string | null {
  if (!customData || typeof customData !== "object" || Array.isArray(customData)) {
    return null;
  }
  const value = (customData as Record<string, unknown>)["organizationId"];
  return typeof value === "string" && value ? value : null;
}

function toSubscriptionSyncInput(
  subscription: {
    id: string;
    status: string;
    customerId?: string | null;
    customData?: unknown;
    items?: Array<{ price?: { id?: string | null } | null } | null> | null;
    nextBilledAt?: string | null;
    currentBillingPeriod?: {
      startsAt?: string | null;
      endsAt?: string | null;
    } | null;
  },
): PaddleSubscriptionSyncInput {
  return {
    id: subscription.id,
    customerId: subscription.customerId ?? null,
    status: subscription.status,
    customData:
      subscription.customData && typeof subscription.customData === "object"
        ? (subscription.customData as Record<string, unknown>)
        : null,
    items: (subscription.items ?? []).map((item) => ({
      price: { id: item?.price?.id ?? null },
    })),
    nextBilledAt: subscription.nextBilledAt ?? null,
    currentBillingPeriod: subscription.currentBillingPeriod
      ? {
          startsAt: subscription.currentBillingPeriod.startsAt ?? null,
          endsAt: subscription.currentBillingPeriod.endsAt ?? null,
        }
      : null,
  };
}

/**
 * Finds Paddle-side subscriptions that belong to an organization by
 * matching subscription custom_data.organizationId — the same key the
 * checkout transaction stamps server-side. This is the authoritative
 * duplicate-check: the local BillingSubscription row can lag behind
 * Paddle while subscription webhooks are still in flight, so checkout
 * must never rely on providerSubscriptionId alone.
 *
 * Returns ok:false on any Paddle API failure — callers MUST fail
 * closed and refuse to create another transaction when the lookup
 * cannot be verified.
 */
export async function findLivePaddleSubscriptionsForOrganization(
  paddle: Paddle,
  organizationId: string,
): Promise<PaddleSubscriptionLookup> {
  try {
    const matches: PaddleSubscriptionSyncInput[] = [];
    let scanned = 0;
    for await (const subscription of paddle.subscriptions.list({
      status: [...LIVE_SUBSCRIPTION_STATUSES],
      perPage: 200,
    })) {
      scanned += 1;
      if (scanned > MAX_SUBSCRIPTIONS_SCANNED) break;
      if (subscription.status === "canceled") continue;
      if (
        subscriptionCustomDataOrganizationId(subscription.customData) ===
        organizationId
      ) {
        matches.push(toSubscriptionSyncInput(subscription));
      }
    }
    return { ok: true, subscriptions: matches };
  } catch {
    return { ok: false };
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
