import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
  resolveBillingProvider,
  paddleEnvironmentForApiKey,
  isPaddleApiKey,
} from "../src/billing/provider.ts";
import { paddleSdkEnvironment } from "../src/billing/paddle/client.ts";
import { readFileSync } from "node:fs";
import {
  resolvePaddleCheckoutPriceId,
  resolvePaddlePriceId,
  resolvePlanIntervalFromPaddlePriceId,
} from "../src/billing/paddle/prices.ts";
import { mapPaddleSubscriptionStatus } from "../src/billing/paddle/sync.ts";
import { verifyPaddleSignature } from "../src/billing/paddle/webhook.ts";
import { parseCheckoutRequest } from "../src/billing/checkout-request.ts";
import {
  getPaddleSubscriptionManagement,
  findLivePaddleSubscriptionsForOrganization,
} from "../src/billing/paddle/subscription.ts";

const PADDLE_ENV = {
  PADDLE_API_KEY: "pdl_sdbx_apikey_01testkey",
  PADDLE_PRICE_STARTER_MONTHLY: "pri_01startermonthly",
  PADDLE_PRICE_STARTER_ANNUAL: "pri_01starterannual",
  PADDLE_PRICE_PROFESSIONAL_MONTHLY: "pri_01promonthly",
  PADDLE_PRICE_PROFESSIONAL_ANNUAL: "pri_01proannual",
  PADDLE_PRICE_STARTER_MONTHLY_NO_TRIAL: "pri_01startermonthlynotrial",
  PADDLE_PRICE_STARTER_ANNUAL_NO_TRIAL: "pri_01starterannualnotrial",
  PADDLE_PRICE_PROFESSIONAL_MONTHLY_NO_TRIAL: "pri_01promonthlynotrial",
  PADDLE_PRICE_PROFESSIONAL_ANNUAL_NO_TRIAL: "pri_01proannualnotrial",
};

test("paddle provider resolves with sandbox or live API keys only", () => {
  assert.deepEqual(
    resolveBillingProvider({ PADDLE_API_KEY: "pdl_sdbx_apikey_01abc" }),
    { key: "paddle" },
  );
  // Live keys resolve — production uses the same provider key.
  assert.deepEqual(
    resolveBillingProvider({ PADDLE_API_KEY: "pdl_live_apikey_01abc" }),
    { key: "paddle" },
  );
  // Malformed/foreign keys still fail closed.
  assert.equal(resolveBillingProvider({ PADDLE_API_KEY: "sk_test_x" }), null);
  assert.equal(
    resolveBillingProvider({ PADDLE_API_KEY: "pdl_apikey_01abc" }),
    null,
  );
  assert.equal(resolveBillingProvider({}), null);
});

test("paddle environment is derived from the API-key prefix", () => {
  assert.equal(
    paddleEnvironmentForApiKey("pdl_sdbx_apikey_01abc"),
    "sandbox",
  );
  assert.equal(paddleEnvironmentForApiKey("pdl_live_apikey_01abc"), "production");
  assert.equal(paddleEnvironmentForApiKey("pdl_apikey_01abc"), null);
  assert.equal(paddleEnvironmentForApiKey("sk_test_x"), null);
  assert.equal(paddleEnvironmentForApiKey(null), null);
  assert.equal(paddleEnvironmentForApiKey(""), null);
});

test("paddle SDK environment maps sandbox and production correctly", () => {
  assert.equal(paddleSdkEnvironment("sandbox"), "sandbox");
  assert.equal(paddleSdkEnvironment("production"), "production");
});

test("isPaddleApiKey accepts only recognized Paddle key formats", () => {
  assert.equal(isPaddleApiKey("pdl_sdbx_apikey_01abc"), true);
  assert.equal(isPaddleApiKey("pdl_live_apikey_01abc"), true);
  assert.equal(isPaddleApiKey("pdl_sdbx_apikey_"), true);
  assert.equal(isPaddleApiKey("pdl_live_apikey_"), true);
  assert.equal(isPaddleApiKey("pdl_sdbx_apikey"), false);
  assert.equal(isPaddleApiKey("pdl_live_apikey"), false);
  assert.equal(isPaddleApiKey("pdl_apikey_01abc"), false);
  assert.equal(isPaddleApiKey("sk_live_x"), false);
  assert.equal(isPaddleApiKey("  pdl_sdbx_apikey_01abc  "), true);
});

test("explicit BILLING_PROVIDER selects paddle or stripe", () => {
  assert.deepEqual(
    resolveBillingProvider({
      BILLING_PROVIDER: "paddle",
      PADDLE_API_KEY: "pdl_sdbx_apikey_01abc",
    }),
    { key: "paddle" },
  );
  // Explicit selection names the provider; credential validity is
  // enforced by the adapter client, not resolution.
  assert.deepEqual(resolveBillingProvider({ BILLING_PROVIDER: "paddle" }), {
    key: "paddle",
  });
  assert.deepEqual(
    resolveBillingProvider({
      BILLING_PROVIDER: "stripe",
      STRIPE_SECRET_KEY: "sk_test_x",
      PADDLE_API_KEY: "pdl_sdbx_apikey_01abc",
    }),
    { key: "stripe" },
  );
  assert.equal(resolveBillingProvider({ BILLING_PROVIDER: "paypal" }), null);
});

test("paddle wins over stripe when both are configured and no explicit provider", () => {
  assert.deepEqual(
    resolveBillingProvider({
      PADDLE_API_KEY: "pdl_sdbx_apikey_01abc",
      STRIPE_SECRET_KEY: "sk_test_x",
    }),
    { key: "paddle" },
  );
});

test("paddle price mapping resolves all four catalog prices", () => {
  assert.equal(
    resolvePaddlePriceId("STARTER", "MONTHLY", PADDLE_ENV),
    "pri_01startermonthly",
  );
  assert.equal(
    resolvePaddlePriceId("STARTER", "ANNUAL", PADDLE_ENV),
    "pri_01starterannual",
  );
  assert.equal(
    resolvePaddlePriceId("PROFESSIONAL", "MONTHLY", PADDLE_ENV),
    "pri_01promonthly",
  );
  assert.equal(
    resolvePaddlePriceId("PROFESSIONAL", "ANNUAL", PADDLE_ENV),
    "pri_01proannual",
  );
});

test("paddle price mapping rejects non-price values and non-checkout plans", () => {
  assert.equal(
    resolvePaddlePriceId("STARTER", "MONTHLY", {
      PADDLE_PRICE_STARTER_MONTHLY: "not-a-price",
    }),
    null,
  );
  assert.equal(resolvePaddlePriceId("ENTERPRISE", "MONTHLY", PADDLE_ENV), null);
  assert.equal(resolvePaddlePriceId("TRIAL", "ANNUAL", PADDLE_ENV), null);
});

test("paddle price reverse lookup resolves plan and interval", () => {
  assert.deepEqual(
    resolvePlanIntervalFromPaddlePriceId("pri_01proannual", PADDLE_ENV),
    { plan: "PROFESSIONAL", interval: "ANNUAL" },
  );
  assert.equal(
    resolvePlanIntervalFromPaddlePriceId("pri_unknown", PADDLE_ENV),
    null,
  );
});

test("checkout request validation is provider-neutral", () => {
  assert.equal(
    parseCheckoutRequest({ plan: "STARTER", interval: "MONTHLY" }).ok,
    true,
  );
  assert.equal(
    parseCheckoutRequest({ plan: "ENTERPRISE", interval: "MONTHLY" }).ok,
    false,
  );
  assert.equal(
    parseCheckoutRequest({ plan: "STARTER", interval: "WEEKLY" }).ok,
    false,
  );
  // Client cannot inject a provider price identifier.
  assert.equal(
    parseCheckoutRequest({
      plan: "STARTER",
      interval: "MONTHLY",
      priceId: "pri_evil",
    }).ok,
    true, // extra fields ignored — server resolves the real price ID
  );
});

test("paddle subscription status mapping is safe and total", () => {
  assert.equal(mapPaddleSubscriptionStatus("active"), "ACTIVE");
  assert.equal(mapPaddleSubscriptionStatus("trialing"), "TRIAL");
  assert.equal(mapPaddleSubscriptionStatus("past_due"), "PAUSED");
  assert.equal(mapPaddleSubscriptionStatus("paused"), "PAUSED");
  assert.equal(mapPaddleSubscriptionStatus("canceled"), "CANCELED");
  // Unknown provider states never become ACTIVE.
  assert.equal(mapPaddleSubscriptionStatus("something_new"), null);
  assert.equal(mapPaddleSubscriptionStatus(""), null);
});

function signPaddle(body, secret, ts) {
  const timestamp = ts ?? Math.floor(Date.now() / 1000);
  const h1 = createHmac("sha256", secret)
    .update(`${timestamp}:${body}`)
    .digest("hex");
  return { header: `ts=${timestamp};h1=${h1}`, timestamp };
}

test("paddle signature verification accepts valid signatures", () => {
  const secret = "pdl_ntfset_01testsecret";
  const body = JSON.stringify({ event_id: "evt_1", event_type: "subscription.updated", data: {} });
  const { header } = signPaddle(body, secret);
  assert.equal(
    verifyPaddleSignature({ rawBody: body, signature: header, secret }),
    true,
  );
});

test("paddle signature verification rejects tampering and forgeries", () => {
  const secret = "pdl_ntfset_01testsecret";
  const body = JSON.stringify({ event_id: "evt_1", event_type: "subscription.updated", data: {} });
  const { header } = signPaddle(body, secret);

  // Wrong secret.
  assert.equal(
    verifyPaddleSignature({
      rawBody: body,
      signature: header,
      secret: "pdl_ntfset_wrong",
    }),
    false,
  );
  // Tampered body.
  assert.equal(
    verifyPaddleSignature({
      rawBody: body.replace("evt_1", "evt_2"),
      signature: header,
      secret,
    }),
    false,
  );
  // Missing signature.
  assert.equal(
    verifyPaddleSignature({ rawBody: body, signature: null, secret }),
    false,
  );
  // Stale timestamp.
  const stale = signPaddle(body, secret, Math.floor(Date.now() / 1000) - 3600);
  assert.equal(
    verifyPaddleSignature({ rawBody: body, signature: stale.header, secret }),
    false,
  );
  // Malformed header.
  assert.equal(
    verifyPaddleSignature({ rawBody: body, signature: "garbage", secret }),
    false,
  );
});

test("paddle trial dates map next_billed_at and billing period correctly", async () => {
  const { paddleTrialDates } = await import("../src/billing/paddle/sync.ts");
  const dates = paddleTrialDates({
    id: "sub_01",
    customerId: "ctm_01",
    status: "trialing",
    nextBilledAt: "2026-12-05T10:00:00.000Z",
    currentBillingPeriod: {
      startsAt: "2026-11-28T10:00:00.000Z",
      endsAt: "2026-12-05T10:00:00.000Z",
    },
  });
  assert.equal(dates.trialStartAt?.toISOString(), "2026-11-28T10:00:00.000Z");
  assert.equal(dates.trialEndAt?.toISOString(), "2026-12-05T10:00:00.000Z");
});

test("paddle trial end falls back to billing period end", async () => {
  const { paddleTrialDates } = await import("../src/billing/paddle/sync.ts");
  const dates = paddleTrialDates({
    id: "sub_01",
    customerId: null,
    status: "trialing",
    nextBilledAt: null,
    currentBillingPeriod: {
      startsAt: "2026-11-28T10:00:00.000Z",
      endsAt: "2026-12-05T10:00:00.000Z",
    },
  });
  assert.equal(dates.trialEndAt?.toISOString(), "2026-12-05T10:00:00.000Z");
});

test("paddle trial dates are null when payload lacks timing fields", async () => {
  const { paddleTrialDates } = await import("../src/billing/paddle/sync.ts");
  const dates = paddleTrialDates({
    id: "sub_01",
    customerId: null,
    status: "trialing",
    nextBilledAt: "not-a-date",
    currentBillingPeriod: null,
  });
  assert.equal(dates.trialStartAt, null);
  assert.equal(dates.trialEndAt, null);
});

function fakePaddlePortalSession(subscriptions) {
  return {
    customerPortalSessions: {
      create: async (customerId, subscriptionIds) => {
        assert.equal(customerId, "ctm_01test");
        assert.deepEqual(subscriptionIds, ["sub_01target"]);
        return {
          urls: {
            general: { overview: "https://portal.example/overview" },
            subscriptions,
          },
        };
      },
    },
  };
}

test("paddle management urls come from an authenticated portal session", async () => {
  const paddle = fakePaddlePortalSession([
    {
      id: "sub_01other",
      cancelSubscription: "https://portal.example/cancel-other",
      updateSubscriptionPaymentMethod: "https://portal.example/pay-other",
      viewSubscription: "https://portal.example/view-other",
    },
    {
      id: "sub_01target",
      cancelSubscription: "https://portal.example/cancel?token=t1",
      updateSubscriptionPaymentMethod: "https://portal.example/pay?token=t1",
      viewSubscription: "https://portal.example/view?token=t1",
    },
  ]);
  const urls = await getPaddleSubscriptionManagement(
    paddle,
    "ctm_01test",
    "sub_01target",
  );
  assert.deepEqual(urls, {
    updatePaymentMethod: "https://portal.example/pay?token=t1",
    cancel: "https://portal.example/cancel?token=t1",
    viewSubscription: "https://portal.example/view?token=t1",
  });
});

test("paddle management urls fall back to the only portal session entry", async () => {
  const paddle = fakePaddlePortalSession([
    {
      id: "sub_01renamed",
      cancelSubscription: "https://portal.example/cancel",
      updateSubscriptionPaymentMethod: "https://portal.example/pay",
      viewSubscription: "https://portal.example/view",
    },
  ]);
  const urls = await getPaddleSubscriptionManagement(
    paddle,
    "ctm_01test",
    "sub_01target",
  );
  assert.equal(urls.cancel, "https://portal.example/cancel");
});

test("paddle management urls are null without a customer id", async () => {
  const paddle = fakePaddlePortalSession([]);
  assert.equal(
    await getPaddleSubscriptionManagement(paddle, null, "sub_01target"),
    null,
  );
});

test("paddle management urls are null when the portal session has no subscriptions", async () => {
  const paddle = fakePaddlePortalSession([]);
  assert.equal(
    await getPaddleSubscriptionManagement(
      paddle,
      "ctm_01test",
      "sub_01target",
    ),
    null,
  );
});

test("paddle management urls are null when portal session creation fails", async () => {
  const paddle = {
    customerPortalSessions: {
      create: async () => {
        throw new Error("forbidden");
      },
    },
  };
  assert.equal(
    await getPaddleSubscriptionManagement(
      paddle,
      "ctm_01test",
      "sub_01target",
    ),
    null,
  );
});

// ── One-time free trial (TrialClaim) ──────────────

test("trial-eligible monthly checkout resolves the trial-enabled price", () => {
  assert.equal(
    resolvePaddleCheckoutPriceId("PROFESSIONAL", "MONTHLY", true, PADDLE_ENV),
    "pri_01promonthly",
  );
  assert.equal(
    resolvePaddleCheckoutPriceId("STARTER", "MONTHLY", true, PADDLE_ENV),
    "pri_01startermonthly",
  );
});

test("trial-consumed monthly checkout resolves the no-trial price", () => {
  assert.equal(
    resolvePaddleCheckoutPriceId("PROFESSIONAL", "MONTHLY", false, PADDLE_ENV),
    "pri_01promonthlynotrial",
  );
  assert.equal(
    resolvePaddleCheckoutPriceId("STARTER", "MONTHLY", false, PADDLE_ENV),
    "pri_01startermonthlynotrial",
  );
});

test("annual checkout always resolves a no-trial price", () => {
  for (const eligible of [true, false]) {
    assert.equal(
      resolvePaddleCheckoutPriceId("PROFESSIONAL", "ANNUAL", eligible, PADDLE_ENV),
      "pri_01proannualnotrial",
    );
    assert.equal(
      resolvePaddleCheckoutPriceId("STARTER", "ANNUAL", eligible, PADDLE_ENV),
      "pri_01starterannualnotrial",
    );
  }
});

test("annual falls back to the legacy no-trial annual price", () => {
  const env = { ...PADDLE_ENV };
  delete env.PADDLE_PRICE_PROFESSIONAL_ANNUAL_NO_TRIAL;
  assert.equal(
    resolvePaddleCheckoutPriceId("PROFESSIONAL", "ANNUAL", false, env),
    "pri_01proannual",
  );
});

test("consumed monthly checkout fails closed without a no-trial price", () => {
  const env = { ...PADDLE_ENV };
  delete env.PADDLE_PRICE_STARTER_MONTHLY_NO_TRIAL;
  // Must NOT fall back to the trial-enabled monthly price.
  assert.equal(
    resolvePaddleCheckoutPriceId("STARTER", "MONTHLY", false, env),
    null,
  );
});

test("trial-eligible monthly checkout fails closed without a trial price", () => {
  const env = { ...PADDLE_ENV };
  delete env.PADDLE_PRICE_PROFESSIONAL_MONTHLY;
  assert.equal(
    resolvePaddleCheckoutPriceId("PROFESSIONAL", "MONTHLY", true, env),
    null,
  );
});

test("no-trial price IDs reverse-resolve to plan and interval", () => {
  assert.deepEqual(
    resolvePlanIntervalFromPaddlePriceId("pri_01promonthlynotrial", PADDLE_ENV),
    { plan: "PROFESSIONAL", interval: "MONTHLY" },
  );
  assert.deepEqual(
    resolvePlanIntervalFromPaddlePriceId("pri_01starterannualnotrial", PADDLE_ENV),
    { plan: "STARTER", interval: "ANNUAL" },
  );
});

// Source-level invariants — the trial claim, webhook marker, and
// checkout guard are DB-coupled, so the durable guarantees are
// asserted against the implementation directly.

test("checkout claims the trial atomically before creating checkout", () => {
  const actions = readFileSync(
    new URL("../app/dashboard/settings/billing-actions.ts", import.meta.url),
    "utf8",
  );
  const claimAt = actions.indexOf("claimTrialForCheckout({");
  const checkoutAt = actions.indexOf("createPaddleCheckout({");
  assert.ok(claimAt > -1, "trial claim missing from checkout action");
  assert.ok(
    checkoutAt > claimAt,
    "trial claim must run before Paddle checkout creation",
  );
  assert.equal(actions.includes('subscription.status !== "CANCELED"'), true);
  // Trial claim is server-resolved — the client cannot pass a flag.
  assert.equal(actions.includes("trialEligible"), true);
});

test("trial claims span organization, user, and provider identity", () => {
  const trial = readFileSync(
    new URL("../src/billing/trial.ts", import.meta.url),
    "utf8",
  );
  // Immutable claim rows for every scope inside one transaction.
  assert.equal(trial.includes("db.transaction"), true);
  assert.equal(trial.includes("TrialClaim.create({"), true);
  assert.equal(trial.includes("organizationId: input.organizationId"), true);
  assert.equal(trial.includes("userId: input.userId"), true);
  assert.equal(trial.includes("providerAccountId: identity.providerAccountId"), true);
  // Unique-violation race handling — a lost race means no trial.
  assert.equal(trial.includes("isUniqueViolation"), true);
  // Claims are never reset — no update/delete path exists.
  assert.equal(trial.includes(".update("), false);
  assert.equal(trial.includes(".delete("), false);
});

test("stable provider identity is persisted at sign-in, not by email", () => {
  const authData = readFileSync(
    new URL("../src/prisma/auth-data.ts", import.meta.url),
    "utf8",
  );
  assert.equal(authData.includes("UserIdentity"), true);
  assert.equal(authData.includes("providerAccountId"), true);
  const auth = readFileSync(new URL("../auth.ts", import.meta.url), "utf8");
  assert.equal(auth.includes("account"), true);
});

test("paddle webhook sync consumes the trial for unmarked orgs", () => {
  const sync = readFileSync(
    new URL("../src/billing/paddle/sync.ts", import.meta.url),
    "utf8",
  );
  assert.equal(sync.includes("markOrganizationTrialConsumed"), true);
  assert.equal(sync.includes('mappedStatus === "TRIAL"'), true);
});

test("billing overview exposes durable trial eligibility", () => {
  const data = readFileSync(
    new URL("../src/prisma/billing-data.ts", import.meta.url),
    "utf8",
  );
  assert.equal(data.includes("hasConsumedTrial"), true);
  assert.equal(data.includes("trialEligible"), true);
});

// ── Paddle-side duplicate-subscription guard ──────────────

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG_ID = "22222222-2222-4222-8222-222222222222";

function paddleSubscriptionEntity(overrides = {}) {
  return {
    id: "sub_01test",
    status: "trialing",
    customerId: "ctm_01test",
    customData: { organizationId: ORG_ID, plan: "STARTER", interval: "MONTHLY" },
    items: [{ price: { id: "pri_01startermonthly" } }],
    nextBilledAt: "2026-12-12T00:00:00.000Z",
    currentBillingPeriod: {
      startsAt: "2026-12-05T00:00:00.000Z",
      endsAt: "2026-12-12T00:00:00.000Z",
    },
    ...overrides,
  };
}

function fakePaddleSubscriptionList(subscriptions) {
  return {
    subscriptions: {
      list: () => subscriptions,
    },
  };
}

test("paddle lookup finds a TRIALING subscription for the organization", async () => {
  const paddle = fakePaddleSubscriptionList([
    paddleSubscriptionEntity({ status: "trialing" }),
  ]);
  const result = await findLivePaddleSubscriptionsForOrganization(
    paddle,
    ORG_ID,
  );
  assert.equal(result.ok, true);
  assert.equal(result.subscriptions.length, 1);
  assert.equal(result.subscriptions[0].id, "sub_01test");
  assert.equal(result.subscriptions[0].status, "trialing");
  assert.equal(result.subscriptions[0].customerId, "ctm_01test");
  assert.equal(
    result.subscriptions[0].items[0].price.id,
    "pri_01startermonthly",
  );
  assert.equal(
    result.subscriptions[0].nextBilledAt,
    "2026-12-12T00:00:00.000Z",
  );
});

test("paddle lookup finds an ACTIVE subscription for the organization", async () => {
  const paddle = fakePaddleSubscriptionList([
    paddleSubscriptionEntity({ status: "active" }),
  ]);
  const result = await findLivePaddleSubscriptionsForOrganization(
    paddle,
    ORG_ID,
  );
  assert.equal(result.ok, true);
  assert.equal(result.subscriptions.length, 1);
  assert.equal(result.subscriptions[0].status, "active");
});

test("paddle lookup ignores other organizations, canceled subs, and missing custom data", async () => {
  const paddle = fakePaddleSubscriptionList([
    paddleSubscriptionEntity({
      id: "sub_other",
      customData: { organizationId: OTHER_ORG_ID },
    }),
    paddleSubscriptionEntity({
      id: "sub_canceled",
      status: "canceled",
    }),
    paddleSubscriptionEntity({
      id: "sub_nodata",
      customData: null,
    }),
  ]);
  const result = await findLivePaddleSubscriptionsForOrganization(
    paddle,
    ORG_ID,
  );
  assert.equal(result.ok, true);
  assert.equal(result.subscriptions.length, 0);
});

test("paddle lookup returns empty when Paddle has no subscriptions", async () => {
  const paddle = fakePaddleSubscriptionList([]);
  const result = await findLivePaddleSubscriptionsForOrganization(
    paddle,
    ORG_ID,
  );
  assert.deepEqual(result, { ok: true, subscriptions: [] });
});

test("paddle lookup fails closed when the Paddle API errors", async () => {
  const paddle = {
    subscriptions: {
      list: () => {
        throw new Error("paddle unavailable");
      },
    },
  };
  const result = await findLivePaddleSubscriptionsForOrganization(
    paddle,
    ORG_ID,
  );
  assert.deepEqual(result, { ok: false });
});

test("checkout action verifies Paddle-side state before claiming trial or creating checkout", () => {
  const actions = readFileSync(
    new URL("../app/dashboard/settings/billing-actions.ts", import.meta.url),
    "utf8",
  );
  const lookupAt = actions.indexOf("findLivePaddleSubscriptionsForOrganization(");
  const claimAt = actions.indexOf("claimTrialForCheckout({");
  const checkoutAt = actions.indexOf("createPaddleCheckout({");
  assert.ok(lookupAt > -1, "Paddle-side subscription lookup missing");
  assert.ok(
    lookupAt < claimAt,
    "Paddle-side check must run before the trial claim",
  );
  assert.ok(
    lookupAt < checkoutAt,
    "Paddle-side check must run before Paddle checkout creation",
  );
  // Fail closed on lookup failure and on a live Paddle subscription.
  assert.equal(actions.includes("paddleLookup.ok"), true);
  assert.equal(actions.includes("syncPaddleSubscription(existing)"), true);
  assert.equal(
    actions.includes("We couldn't verify your subscription status"),
    true,
  );
});

test("billing page reconciles Paddle state before rendering checkout CTAs", () => {
  const page = readFileSync(
    new URL("../app/dashboard/billing/page.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(page.includes("reconcilePaddleOrganizationBilling"), true);
  assert.equal(page.includes("paddleCheckoutSuspended"), true);
  assert.equal(page.includes("suppressCheckout"), true);

  const plans = readFileSync(
    new URL("../app/dashboard/billing/billing-plans.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(plans.includes("suppressCheckout"), true);
});
