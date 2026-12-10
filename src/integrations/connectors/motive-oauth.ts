import { IntegrationError, redactSecrets } from "../errors.ts";
import {
  buildAuthorizationUrl,
  exchangeAuthorizationCode,
  refreshAccessToken,
  type OAuthFetch,
  type OAuthTokens,
} from "../oauth.ts";
import type { OAuthConnectorHandlers } from "../connector.ts";

/**
 * Motive (KeepTruckin) OAuth 2.0 adapter.
 *
 * Motive's documented endpoints are public knowledge, so they are the
 * defaults; every value can still be overridden by environment for
 * regional deployments or future endpoint changes. The OAuth app client
 * id/secret are always required and never defaulted — the adapter fails
 * closed (`isConfigured() === false`) until MOTIVE_OAUTH_CLIENT_ID and
 * MOTIVE_OAUTH_CLIENT_SECRET are present.
 *
 * Required environment:
 *   MOTIVE_OAUTH_CLIENT_ID       — OAuth app client id (developer portal)
 *   MOTIVE_OAUTH_CLIENT_SECRET   — OAuth app client secret
 * Optional:
 *   MOTIVE_OAUTH_AUTHORIZE_URL   — default https://gomotive.com/oauth/authorize
 *   MOTIVE_OAUTH_TOKEN_URL       — default https://keeptruckin.com/oauth/token
 *   MOTIVE_OAUTH_REVOKE_URL      — provider revocation endpoint, if documented
 *   MOTIVE_OAUTH_SCOPES          — space-separated scope list
 *   MOTIVE_OAUTH_REDIRECT_URI    — pre-registered redirect URI override
 *                                 (Motive apps register the Success Redirect
 *                                 URI in the developer portal; otherwise the
 *                                 request-derived callback URL is used)
 */

const DEFAULT_AUTHORIZE_URL = "https://gomotive.com/oauth/authorize";
const DEFAULT_TOKEN_URL = "https://keeptruckin.com/oauth/token";
const DEFAULT_SCOPES = [
  "vehicles.read",
  "users.read",
  "locations.vehicle_locations_list",
  "hos_logs.hours_of_service",
];

const ENV = {
  clientId: "MOTIVE_OAUTH_CLIENT_ID",
  clientSecret: "MOTIVE_OAUTH_CLIENT_SECRET",
  authorizeUrl: "MOTIVE_OAUTH_AUTHORIZE_URL",
  tokenUrl: "MOTIVE_OAUTH_TOKEN_URL",
  revokeUrl: "MOTIVE_OAUTH_REVOKE_URL",
  scopes: "MOTIVE_OAUTH_SCOPES",
  redirectUri: "MOTIVE_OAUTH_REDIRECT_URI",
} as const;

export type MotiveOAuthConfig = {
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  revokeUrl: string | null;
  scopes: string[];
  redirectUri: string | null;
};

function envValue(name: string): string | null {
  const value = process.env[name];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function validHttpUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? value : null;
  } catch {
    return null;
  }
}

/**
 * Returns the Motive OAuth configuration, or null when the required client
 * credentials are absent. Never throws for missing config — callers use
 * this to render an honest "not configured" state.
 */
export function getMotiveOAuthConfig(): MotiveOAuthConfig | null {
  const clientId = envValue(ENV.clientId);
  const clientSecret = envValue(ENV.clientSecret);
  if (!clientId || !clientSecret) return null;

  const scopes = (envValue(ENV.scopes) ?? DEFAULT_SCOPES.join(" "))
    .split(/[\s,]+/)
    .map((scope) => scope.trim())
    .filter(Boolean);

  return {
    clientId,
    clientSecret,
    authorizeUrl: validHttpUrl(envValue(ENV.authorizeUrl)) ?? DEFAULT_AUTHORIZE_URL,
    tokenUrl: validHttpUrl(envValue(ENV.tokenUrl)) ?? DEFAULT_TOKEN_URL,
    revokeUrl: validHttpUrl(envValue(ENV.revokeUrl)),
    scopes,
    redirectUri: validHttpUrl(envValue(ENV.redirectUri)),
  };
}

export function isMotiveOAuthConfigured(): boolean {
  return getMotiveOAuthConfig() !== null;
}

function requireConfig(): MotiveOAuthConfig {
  const config = getMotiveOAuthConfig();
  if (!config) {
    throw new IntegrationError(
      "CREDENTIAL_UNAVAILABLE",
      "Motive OAuth is not configured. Set MOTIVE_OAUTH_CLIENT_ID and MOTIVE_OAUTH_CLIENT_SECRET once the Motive developer app exists.",
    );
  }
  return config;
}

function resolveRedirectUri(
  config: MotiveOAuthConfig,
  redirectUri: string,
): string {
  // Motive requires the Success Redirect URI registered on the app; an env
  // override wins when the registered URI differs from the request host.
  return config.redirectUri ?? redirectUri;
}

async function tokenCall(
  fn: () => Promise<OAuthTokens>,
  what: string,
): Promise<OAuthTokens> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof IntegrationError) throw error;
    throw new IntegrationError(
      "PROVIDER_ERROR",
      `Motive OAuth ${what} failed: ${redactSecrets(
        error instanceof Error ? error.message : "unknown error",
      ).slice(0, 200)}`,
    );
  }
}

export function createMotiveOAuthHandlers(options?: {
  fetchImpl?: OAuthFetch;
}): OAuthConnectorHandlers {
  const fetchImpl = options?.fetchImpl;

  const handlers: OAuthConnectorHandlers = {
    isConfigured() {
      return isMotiveOAuthConfigured();
    },

    buildAuthorizationUrl({ redirectUri, state }) {
      const config = requireConfig();
      return buildAuthorizationUrl({
        authorizeUrl: config.authorizeUrl,
        clientId: config.clientId,
        redirectUri: resolveRedirectUri(config, redirectUri),
        state,
        scopes: config.scopes,
      });
    },

    exchangeCode({ code, redirectUri }) {
      const config = requireConfig();
      return tokenCall(
        () =>
          exchangeAuthorizationCode({
            tokenUrl: config.tokenUrl,
            clientId: config.clientId,
            clientSecret: config.clientSecret,
            code,
            redirectUri: resolveRedirectUri(config, redirectUri),
            fetchImpl,
          }),
        "code exchange",
      );
    },

    refreshToken({ refreshToken }) {
      const config = requireConfig();
      return tokenCall(
        () =>
          refreshAccessToken({
            tokenUrl: config.tokenUrl,
            clientId: config.clientId,
            clientSecret: config.clientSecret,
            refreshToken,
            fetchImpl,
          }),
        "token refresh",
      );
    },
  };

  // Provider-side revocation is only wired when Motive documents an
  // endpoint; until then local credential revocation is the boundary.
  const revokeUrl = getMotiveOAuthConfig()?.revokeUrl ?? null;
  if (revokeUrl) {
    handlers.revokeToken = async ({ token }) => {
      const fetcher = fetchImpl ?? ((url, init) => fetch(url, init));
      try {
        await fetcher(revokeUrl, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token }).toString(),
        });
      } catch {
        // Best-effort only — local revocation already happened.
      }
    };
  }

  return handlers;
}
