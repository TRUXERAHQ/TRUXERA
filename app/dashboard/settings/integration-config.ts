export const MCLEOD_TNT_PROVIDER_KEY = "mcleod-track-and-trace";
export const MCLEOD_TNT_SANDBOX_BASE_URL =
  "https://api.mcleodsoftware.com/trackandtrace-sandbox";
export const MCLEOD_TNT_PRODUCTION_BASE_URL =
  "https://api.mcleodsoftware.com/trackandtrace";
export const MCLEOD_TNT_DEFAULT_TENANT = "2";

const TENANT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Builds provider-specific non-secret connection config for the API-token
 * connect flow. The client selects an environment; the server derives the
 * base URL itself so arbitrary URLs are never trusted from the client.
 * Returns `config: undefined` for providers without configurable options.
 */
export function buildConnectConfig(
  providerKey: string,
  input: { environment?: unknown; tenantId?: unknown },
):
  | { ok: true; config?: Record<string, unknown> }
  | { ok: false; error: string } {
  if (providerKey !== MCLEOD_TNT_PROVIDER_KEY) {
    if (input.environment !== undefined || input.tenantId !== undefined) {
      return {
        ok: false,
        error: "Connection options are only supported for McLeod Track & Trace.",
      };
    }
    return { ok: true };
  }

  const rawEnvironment =
    typeof input.environment === "string" ? input.environment.trim() : "";
  const environment =
    rawEnvironment === "" || rawEnvironment === "sandbox"
      ? "sandbox"
      : rawEnvironment === "production"
        ? "production"
        : null;
  if (!environment) {
    return { ok: false, error: "Select a valid McLeod environment." };
  }

  const tenantId =
    typeof input.tenantId === "string" ? input.tenantId.trim() : "";
  if (environment === "production" && !tenantId) {
    return {
      ok: false,
      error: "Enter your McLeod tenant ID for a production connection.",
    };
  }
  if (tenantId && !TENANT_ID_PATTERN.test(tenantId)) {
    return {
      ok: false,
      error: "Enter a valid McLeod tenant ID (letters, numbers, - or _).",
    };
  }

  return {
    ok: true,
    config: {
      baseUrl:
        environment === "production"
          ? MCLEOD_TNT_PRODUCTION_BASE_URL
          : MCLEOD_TNT_SANDBOX_BASE_URL,
      tenantId: tenantId || MCLEOD_TNT_DEFAULT_TENANT,
    },
  };
}
