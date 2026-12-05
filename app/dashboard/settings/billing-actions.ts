"use server";

import { headers } from "next/headers";
import { auth } from "@/auth";
import { isUuid } from "@/src/trucks/truck-policy";
import {
  ACCOUNT_SUSPENDED_ERROR,
  isAccountWritable,
} from "@/src/account/account-status";
import { canAdministerOrganizationSettings } from "@/src/settings/organization-settings";
import { getMembershipForUserInOrganization } from "@/src/prisma/organization-data";
import { connectDatabase, db } from "@/src/prisma/db";
import { resolveBillingProvider } from "@/src/billing/provider";
import { parseCheckoutRequest } from "@/src/billing/checkout-request";
import {
  createCheckoutSession,
  getStripeClient,
} from "@/src/billing/stripe/checkout";
import { createPaddleCheckout } from "@/src/billing/paddle/checkout";
import { getPaddleClient } from "@/src/billing/paddle/client";
import { findLivePaddleSubscriptionsForOrganization } from "@/src/billing/paddle/subscription";
import { syncPaddleSubscription } from "@/src/billing/paddle/sync";
import { claimTrialForCheckout } from "@/src/billing/trial";

export type CheckoutActionState = {
  error?: string;
  url?: string;
};

/**
 * Starts a provider checkout session for the caller's organization.
 * OWNER/ADMIN only, active organizations only, plan/interval validated
 * against the catalog, Price ID resolved server-side by the configured
 * provider (Paddle or Stripe). Returns the provider-hosted checkout URL
 * for the client to navigate to — the browser never supplies a price,
 * customer, or session identifier.
 */
export async function startBillingCheckoutAction(
  _previousState: CheckoutActionState,
  formData: FormData,
): Promise<CheckoutActionState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Please sign in to continue." };

  const organizationId = formData.get("organizationId");
  if (!isUuid(organizationId)) {
    return { error: "The selected organization could not be found." };
  }

  const parsed = parseCheckoutRequest({
    plan: formData.get("plan"),
    interval: formData.get("interval"),
  });
  if (!parsed.ok) return { error: parsed.error };

  const provider = resolveBillingProvider()?.key;
  if (provider !== "stripe" && provider !== "paddle") {
    return { error: "Billing is not configured for this workspace." };
  }

  await connectDatabase();

  const membership = await getMembershipForUserInOrganization(
    session.user.id,
    organizationId,
  );
  if (!membership || !canAdministerOrganizationSettings(membership.role)) {
    return {
      error: "Only organization owners and admins can manage billing.",
    };
  }

  const organization = await db.orm.public.Organization.where({
    id: organizationId,
  }).first();
  if (!organization) {
    return { error: "The selected organization could not be found." };
  }
  if (!isAccountWritable(organization.status)) {
    return { error: ACCOUNT_SUSPENDED_ERROR };
  }

  const subscription = await db.orm.public.BillingSubscription.where({
    organizationId,
  }).first();

  // Self-serve checkout only creates NEW subscriptions. There is no
  // upgrade/downgrade/proration workflow yet, so allowing checkout while
  // a provider subscription is live would create a second Paddle
  // subscription and double-bill the customer.
  if (
    subscription?.providerSubscriptionId &&
    subscription.status !== "CANCELED"
  ) {
    return {
      error:
        "You already have an active subscription. Plan changes are not yet self-serve — contact support.",
    };
  }

  const headerList = await headers();
  const host =
    headerList.get("x-forwarded-host") ?? headerList.get("host") ?? "";
  const proto = headerList.get("x-forwarded-proto") ?? "https";
  const baseUrl = host ? `${proto}://${host}` : "";
  if (!baseUrl) {
    return { error: "Checkout could not be started." };
  }

  const checkoutInput = {
    organizationId,
    plan: parsed.plan,
    interval: parsed.interval,
  };
  let result: { ok: true; url: string } | { ok: false; error: string };
  if (provider === "stripe") {
    const stripe = getStripeClient();
    if (!stripe) {
      return { error: "Billing is not configured for this workspace." };
    }
    result = await createCheckoutSession({
      stripe,
      ...checkoutInput,
      customerId: subscription?.providerCustomerId ?? null,
      customerEmail: session.user.email ?? null,
      baseUrl,
    });
  } else {
    const paddle = getPaddleClient();
    if (!paddle) {
      return { error: "Billing is not configured for this workspace." };
    }
    // Paddle-side duplicate guard: the local providerSubscriptionId can
    // lag behind Paddle while subscription webhooks are in flight (e.g.
    // the user returns from checkout seconds after paying). Verify
    // against Paddle itself before creating another transaction — and
    // fail closed when the lookup cannot be verified, so a transient
    // API failure can never produce a duplicate subscription or an
    // unexpected immediate charge via the no-trial price.
    const paddleLookup = await findLivePaddleSubscriptionsForOrganization(
      paddle,
      organizationId,
    );
    if (!paddleLookup.ok) {
      return {
        error:
          "We couldn't verify your subscription status with our payment provider. Please refresh and try again shortly.",
      };
    }
    if (paddleLookup.subscriptions.length > 0) {
      // Reconcile the live subscription into local state through the
      // same mapping webhooks use, then refuse a second checkout.
      for (const existing of paddleLookup.subscriptions) {
        await syncPaddleSubscription(existing);
      }
      return {
        error:
          "You already have an active subscription. Plan changes are not yet self-serve — contact support.",
      };
    }
    // One-time trial rule: only a monthly checkout for scopes that have
    // never consumed a trial (organization, user, linked provider
    // identities) may use the trial-enabled price. The claim writes
    // immutable TrialClaim rows under unique constraints — a lost race
    // simply resolves the no-trial price rather than erroring.
    const trialEligible =
      parsed.interval === "MONTHLY" &&
      (await claimTrialForCheckout({
        organizationId,
        userId: session.user.id,
      }));
    result = await createPaddleCheckout({
      paddle,
      ...checkoutInput,
      checkoutPageUrl: `${baseUrl}/checkout/paddle`,
      trialEligible,
    });
  }

  if (!result.ok) return { error: result.error };
  return { url: result.url };
}
