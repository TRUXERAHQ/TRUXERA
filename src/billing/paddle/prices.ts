import type { BillingInterval, BillingPlanKey } from "../billing.ts";
import { CHECKOUT_PLANS } from "../checkout-request.ts";

/**
 * TRUXERA plan + billing interval → Paddle Price ID.
 *
 * Price IDs are provider identifiers resolved from environment
 * configuration — never accepted from the client. The TRUXERA catalog
 * remains the commercial source of truth; these IDs only point at the
 * matching Paddle Price objects (created once in Paddle Sandbox).
 *
 * TRIAL and ENTERPRISE have no public checkout price by design.
 *
 * Trial rule: the 7-day card-required trial is a Paddle price-level
 * attribute on the monthly trial prices. An organization may consume it
 * exactly once ever (Organization.trialConsumedAt is authoritative).
 * Trial-eligible monthly checkout resolves the trial-enabled price;
 * every other checkout resolves a dedicated no-trial price so Paddle
 * can never grant a second trial.
 */

const TRIAL_PRICE_ENV_VARS: Partial<
  Record<BillingPlanKey, Partial<Record<BillingInterval, string>>>
> = {
  STARTER: {
    MONTHLY: "PADDLE_PRICE_STARTER_MONTHLY",
  },
  PROFESSIONAL: {
    MONTHLY: "PADDLE_PRICE_PROFESSIONAL_MONTHLY",
  },
};

const NO_TRIAL_PRICE_ENV_VARS: Partial<
  Record<BillingPlanKey, Record<BillingInterval, string>>
> = {
  STARTER: {
    MONTHLY: "PADDLE_PRICE_STARTER_MONTHLY_NO_TRIAL",
    ANNUAL: "PADDLE_PRICE_STARTER_ANNUAL_NO_TRIAL",
  },
  PROFESSIONAL: {
    MONTHLY: "PADDLE_PRICE_PROFESSIONAL_MONTHLY_NO_TRIAL",
    ANNUAL: "PADDLE_PRICE_PROFESSIONAL_ANNUAL_NO_TRIAL",
  },
};

/** @deprecated Use resolvePaddleCheckoutPriceId — kept for callers that only need the trial price. */
const PRICE_ENV_VARS: Partial<
  Record<BillingPlanKey, Record<BillingInterval, string>>
> = {
  STARTER: {
    MONTHLY: "PADDLE_PRICE_STARTER_MONTHLY",
    ANNUAL: "PADDLE_PRICE_STARTER_ANNUAL",
  },
  PROFESSIONAL: {
    MONTHLY: "PADDLE_PRICE_PROFESSIONAL_MONTHLY",
    ANNUAL: "PADDLE_PRICE_PROFESSIONAL_ANNUAL",
  },
};

export type PriceEnv = Record<string, string | undefined>;

function priceIdFromEnv(envName: string | undefined, env: PriceEnv) {
  const value = envName ? env[envName]?.trim() : undefined;
  return value && value.startsWith("pri_") ? value : null;
}

/**
 * Resolves the Paddle Price ID for a checkout. `trialEligible` must be
 * true only when the organization has never consumed its one-time
 * trial (trialConsumedAt == null) — and only monthly checkouts can
 * carry the trial, so annual always resolves the no-trial price.
 */
export function resolvePaddleCheckoutPriceId(
  plan: BillingPlanKey,
  interval: BillingInterval,
  trialEligible: boolean,
  env: PriceEnv = process.env,
): string | null {
  if (trialEligible && interval === "MONTHLY") {
    const trialPrice = priceIdFromEnv(
      TRIAL_PRICE_ENV_VARS[plan]?.MONTHLY,
      env,
    );
    if (trialPrice) return trialPrice;
    // A missing trial price must never silently fall back to a
    // no-trial price for an eligible org — fail closed instead.
    return null;
  }
  const noTrial = priceIdFromEnv(NO_TRIAL_PRICE_ENV_VARS[plan]?.[interval], env);
  if (noTrial) return noTrial;
  // Annual prices carry no trial_period in Paddle, so the legacy
  // annual price is a safe fallback while dedicated no-trial prices
  // are being provisioned. Monthly must NOT fall back — its legacy
  // price is the trial-enabled one.
  if (interval === "ANNUAL") {
    return priceIdFromEnv(PRICE_ENV_VARS[plan]?.ANNUAL, env);
  }
  return null;
}

export function resolvePaddlePriceId(
  plan: BillingPlanKey,
  interval: BillingInterval,
  env: PriceEnv = process.env,
): string | null {
  const envName = PRICE_ENV_VARS[plan]?.[interval];
  if (!envName) return null;
  return priceIdFromEnv(envName, env);
}

/**
 * Reverse lookup: Paddle Price ID → TRUXERA plan + interval, used when
 * synchronizing subscriptions created outside checkout metadata.
 * Matches both trial-enabled and no-trial price IDs.
 */
export function resolvePlanIntervalFromPaddlePriceId(
  priceId: string | null | undefined,
  env: PriceEnv = process.env,
): { plan: BillingPlanKey; interval: BillingInterval } | null {
  if (!priceId) return null;
  for (const plan of CHECKOUT_PLANS) {
    for (const interval of ["MONTHLY", "ANNUAL"] as const) {
      const candidates = [
        resolvePaddlePriceId(plan, interval, env),
        priceIdFromEnv(NO_TRIAL_PRICE_ENV_VARS[plan]?.[interval], env),
      ];
      if (candidates.includes(priceId)) {
        return { plan, interval };
      }
    }
  }
  return null;
}

export function isPaddleCheckoutPlan(plan: BillingPlanKey): boolean {
  return CHECKOUT_PLANS.includes(plan);
}
