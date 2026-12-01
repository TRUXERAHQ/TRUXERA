import { Environment, Paddle } from "@paddle/paddle-node-sdk";
import {
  paddleEnvironmentForApiKey,
  type PaddleEnvironment,
} from "../provider.ts";

/**
 * Paddle adapter — server-side only. The API key never leaves this
 * module: it is read from PADDLE_API_KEY, never logged, never sent to
 * the client, and never stored.
 *
 * ENVIRONMENT-SAFE: the Paddle environment is derived from the API-key
 * prefix — pdl_sdbx_apikey_ selects Sandbox, pdl_live_apikey_ selects
 * Production. Anything else fails closed (no client is created).
 */

let client: Paddle | null | undefined;

/** The environment implied by the configured API key, or null. */
export function getPaddleEnvironment(): PaddleEnvironment | null {
  return paddleEnvironmentForApiKey(process.env["PADDLE_API_KEY"]);
}

export function getPaddleApiKey(): string | null {
  const key = process.env["PADDLE_API_KEY"]?.trim();
  return paddleEnvironmentForApiKey(key) !== null ? key! : null;
}

/** Maps the resolved environment onto the Paddle SDK enum. */
export function paddleSdkEnvironment(environment: PaddleEnvironment) {
  return environment === "production"
    ? Environment.production
    : Environment.sandbox;
}

export function getPaddleClient(): Paddle | null {
  if (client !== undefined) return client;
  const key = getPaddleApiKey();
  const environment = getPaddleEnvironment();
  client =
    key && environment
      ? new Paddle(key, { environment: paddleSdkEnvironment(environment) })
      : null;
  return client;
}

/** Paddle notification-destination signing secret (pdl_ntfset_…). */
export function getPaddleWebhookSecret(): string | null {
  const secret = process.env["PADDLE_WEBHOOK_SECRET"]?.trim();
  return secret && secret.startsWith("pdl_ntfset_") ? secret : null;
}

export const PADDLE_PROVIDER_KEY = "paddle";
