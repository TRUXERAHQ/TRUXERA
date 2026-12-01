/**
 * Billing provider boundary.
 *
 * Core TRUXERA code must never import a payment-provider SDK. Provider
 * adapters (Paddle, Stripe) implement BillingProvider behind this
 * interface and are selected by configuration — core logic only sees
 * the resolved provider key stored on BillingSubscription.providerKey.
 *
 * Paddle resolves when a Sandbox or Live API key is configured; the
 * adapter itself refuses unrecognized key formats, so a malformed key
 * fails closed. The key prefix selects the Paddle environment — sandbox
 * keys can never reach production and live keys can never reach
 * sandbox. Stripe
 * resolves when STRIPE_SECRET_KEY is configured and likewise refuses
 * non-test keys. BILLING_PROVIDER, when set, must name a supported
 * provider; an unknown value resolves to null rather than fabricating
 * a provider.
 */

export interface BillingProvider {
  /** Stable provider identifier stored on subscriptions. */
  readonly key: string;
}

export type BillingProviderEnv = {
  BILLING_PROVIDER?: string | undefined;
  PADDLE_API_KEY?: string | undefined;
  STRIPE_SECRET_KEY?: string | undefined;
};

/** Paddle environments selectable by API-key prefix. */
export type PaddleEnvironment = "sandbox" | "production";

/** Only well-formed Paddle Sandbox API keys are accepted. */
export function isSandboxPaddleApiKey(
  key: string | null | undefined,
): boolean {
  return typeof key === "string" && key.trim().startsWith("pdl_sdbx_apikey_");
}

/** Only well-formed Paddle Live API keys are accepted. */
export function isLivePaddleApiKey(
  key: string | null | undefined,
): boolean {
  return typeof key === "string" && key.trim().startsWith("pdl_live_apikey_");
}

/**
 * Resolves the Paddle environment implied by an API key. The key prefix
 * is the single source of truth: sandbox keys can never select the
 * production environment and vice versa. Returns null for anything that
 * is not a recognized Paddle key format.
 */
export function paddleEnvironmentForApiKey(
  key: string | null | undefined,
): PaddleEnvironment | null {
  const trimmed = typeof key === "string" ? key.trim() : key;
  if (isSandboxPaddleApiKey(trimmed)) return "sandbox";
  if (isLivePaddleApiKey(trimmed)) return "production";
  return null;
}

/** Any recognized Paddle API key (sandbox or live). */
export function isPaddleApiKey(key: string | null | undefined): boolean {
  return paddleEnvironmentForApiKey(key) !== null;
}

/**
 * Resolves the configured billing provider. Returns null when billing is
 * not configured — the application remains fully functional and the
 * billing UI shows an honest unavailable state.
 *
 * Precedence: explicit BILLING_PROVIDER > Paddle key (sandbox or live)
 * > Stripe test key. Paddle is the current provider; Stripe remains a valid
 * preserved implementation selectable via BILLING_PROVIDER=stripe.
 */
export function resolveBillingProvider(
  env: BillingProviderEnv = {
    BILLING_PROVIDER: process.env["BILLING_PROVIDER"],
    PADDLE_API_KEY: process.env["PADDLE_API_KEY"],
    STRIPE_SECRET_KEY: process.env["STRIPE_SECRET_KEY"],
  },
): BillingProvider | null {
  const explicit = env.BILLING_PROVIDER?.trim();
  if (explicit) {
    // Explicit selection names the provider; adapter usability (valid
    // test/sandbox credentials) is verified separately by each client.
    if (explicit === "paddle" || explicit === "stripe") {
      return { key: explicit };
    }
    return null;
  }
  if (isPaddleApiKey(env.PADDLE_API_KEY)) {
    return { key: "paddle" };
  }
  if (env.STRIPE_SECRET_KEY?.trim()) {
    return { key: "stripe" };
  }
  return null;
}
