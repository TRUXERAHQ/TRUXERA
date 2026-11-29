import type { Paddle } from "@paddle/paddle-node-sdk";
import type { BillingInterval, BillingPlanKey } from "../billing.ts";
import { redactSecrets } from "../../integrations/errors.ts";
import { resolvePaddleCheckoutPriceId } from "./prices.ts";

function logCheckoutFailure(context: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  // Paddle API errors describe request problems only — never secrets.
  console.error(
    `[billing:paddle] checkout failed (${context}):`,
    redactSecrets(message).slice(0, 300),
  );
}

export type PaddleCheckoutResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

/**
 * Creates a Paddle transaction for a subscription checkout.
 *
 * The client may only name plan + interval (validated upstream by
 * parseCheckoutRequest); the Paddle Price ID is resolved server-side
 * from environment configuration. The transaction carries only
 * non-sensitive metadata (organization, plan, interval) so webhook
 * synchronization can resolve the tenant without trusting the browser
 * return flow. Quantity is fixed at 1 — TRUXERA billing is per
 * organization, never per user, delivery, or unit.
 *
 * Returns the Paddle-hosted checkout URL. The browser is redirected
 * there; subscription activation only happens via validated Paddle
 * notifications — the return URL is never authoritative.
 */
export async function createPaddleCheckout(input: {
  paddle: Paddle;
  organizationId: string;
  plan: BillingPlanKey;
  interval: BillingInterval;
  /**
   * Approved-domain URL of our Paddle.js checkout page. Paddle composes
   * the returned checkout URL as `<checkoutPageUrl>?_ptxn=<txn-id>`;
   * Paddle.js on that page opens the checkout overlay. Must be a domain
   * approved in the Paddle dashboard.
   */
  checkoutPageUrl: string;
  /**
   * True only when the organization won the one-time trial claim for
   * this checkout (the organization never consumed a trial). Resolves
   * the trial-enabled monthly price; false resolves the dedicated
   * no-trial price so Paddle can never grant a second trial.
   */
  trialEligible: boolean;
}): Promise<PaddleCheckoutResult> {
  const priceId = resolvePaddleCheckoutPriceId(
    input.plan,
    input.interval,
    input.trialEligible,
  );
  if (!priceId) {
    return {
      ok: false,
      error: "This plan is not currently available for checkout.",
    };
  }

  const customData = {
    organizationId: input.organizationId,
    plan: input.plan,
    interval: input.interval,
  };

  try {
    const transaction = await input.paddle.transactions.create({
      items: [{ priceId, quantity: 1 }],
      customData,
      checkout: { url: input.checkoutPageUrl },
    });
    const url = transaction.checkout?.url ?? null;
    if (!url) {
      // Paddle omits checkout.url when no approved default payment link
      // is configured for the account.
      logCheckoutFailure("missing-checkout-url", transaction.status);
      return { ok: false, error: "Checkout could not be started." };
    }
    return { ok: true, url };
  } catch (error) {
    logCheckoutFailure("transactions.create", error);
    return { ok: false, error: "Checkout could not be started." };
  }
}
