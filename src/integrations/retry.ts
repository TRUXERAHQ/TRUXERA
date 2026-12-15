import { IntegrationError } from "./errors.ts";

/**
 * Provider-agnostic retry policy for integration operations.
 *
 * Only errors already classified as retryable by `IntegrationError`
 * (RATE_LIMITED, NETWORK_FAILURE, PROVIDER_UNAVAILABLE, PROVIDER_ERROR)
 * are retried. Permanent failures — auth, validation, mapping, config —
 * are never retried. Delays are deterministic: exponential backoff with
 * a provider-supplied Retry-After hint taking precedence, all bounded
 * by `maxDelayMs`. `sleep` is injectable so tests never wait.
 */
export type RetryPolicy = {
  /** Total attempts including the first try. Minimum 1. */
  maxAttempts: number;
  /** Delay before the second attempt. */
  baseDelayMs: number;
  /** Upper bound for any single backoff delay. */
  maxDelayMs: number;
  /** Injectable delay function; defaults to a real timer. */
  sleep?: (ms: number) => Promise<void>;
};

export const DEFAULT_SYNC_RETRY_POLICY: RetryPolicy = {
  maxAttempts: 3,
  baseDelayMs: 1_000,
  maxDelayMs: 30_000,
};

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Exponential backoff for attempt N (1-based, N >= 2). */
export function backoffDelayMs(
  policy: Pick<RetryPolicy, "baseDelayMs" | "maxDelayMs">,
  attempt: number,
): number {
  const exponential = policy.baseDelayMs * 2 ** (attempt - 2);
  return Math.min(exponential, policy.maxDelayMs);
}

/**
 * Effective delay before the given upcoming `attempt` (2 = first retry):
 * the larger of exponential backoff and any provider Retry-After hint,
 * capped by maxDelayMs so a misbehaving provider cannot stall a sync
 * indefinitely.
 */
export function retryDelayMs(
  policy: Pick<RetryPolicy, "baseDelayMs" | "maxDelayMs">,
  attempt: number,
  error: unknown,
): number {
  const backoff = backoffDelayMs(policy, attempt);
  const retryAfter =
    error instanceof IntegrationError && error.retryAfterMs
      ? error.retryAfterMs
      : 0;
  return Math.min(Math.max(backoff, retryAfter), policy.maxDelayMs);
}

function isRetryableFailure(error: unknown): boolean {
  return error instanceof IntegrationError && error.retryable;
}

/**
 * Runs `fn` until it succeeds, a non-retryable error is thrown, or
 * `maxAttempts` is exhausted — in which case the LAST error is thrown
 * unchanged so callers record the real failure.
 */
export async function executeWithRetry<T>(
  fn: () => Promise<T>,
  policy: RetryPolicy,
): Promise<T> {
  const maxAttempts = Math.max(1, Math.floor(policy.maxAttempts));
  const sleep = policy.sleep ?? defaultSleep;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isRetryableFailure(error)) {
        throw error;
      }
      await sleep(retryDelayMs(policy, attempt + 1, error));
    }
  }
  // Unreachable: the loop either returns or throws.
  throw lastError;
}
