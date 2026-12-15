import type {
  ConnectionCheck,
  ConnectionContext,
  ConnectorDescriptor,
  ConnectorFeedWarning,
  FetchResult,
  IntegrationConnector,
  SyncContext,
} from "../connector.ts";
import type { ConnectorSignal } from "../connector.ts";
import type { IntegrationCredentialPayload } from "../auth.ts";
import { IntegrationError, redactSecrets, toSafeIntegrationError } from "../errors.ts";
import {
  extractMotiveHosSignals,
  extractMotiveLocationSignals,
  isMotiveDriverEntry,
  mapMotiveDriver,
  mapMotiveVehicle,
  unwrapMotiveItems,
} from "./motive-normalize.ts";
import type { NormalizedEntity } from "../normalize.ts";
import { createMotiveOAuthHandlers } from "./motive-oauth.ts";
import type { OAuthFetch } from "../oauth.ts";

export const MOTIVE_PROVIDER_KEY = "motive";
export const MOTIVE_DEFAULT_BASE_URL = "https://api.gomotive.com";
export const MOTIVE_EXPECTED_SYNC_INTERVAL_MINUTES = 30;

const MAX_PAGES = 20;
const MAX_ENTRIES_PER_FEED = 5000;
const MAX_SIGNALS_PER_SYNC = 20000;
const DEFAULT_PER_PAGE = 100;
const MAX_PER_PAGE = 100;
const DEFAULT_HOS_DAYS_BACK = 7;
const LOCATION_VERSIONS = ["v1", "v2", "v3"] as const;

export type MotiveFetchResponse = {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
};

export type MotiveFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; signal?: AbortSignal },
) => Promise<MotiveFetchResponse>;

export type MotiveClient = {
  get(
    path: string,
    params?: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<{ status: number; headers: { get(name: string): string | null }; body: unknown }>;
};

export function createMotiveClient(input: {
  baseUrl: string;
  accessToken: string;
  fetchImpl?: MotiveFetch;
}): MotiveClient {
  const fetchImpl: MotiveFetch =
    input.fetchImpl ??
    ((url, init) => fetch(url, init) as Promise<MotiveFetchResponse>);
  const baseUrl = input.baseUrl.replace(/\/+$/, "");

  return {
    async get(path, params, signal) {
      const query = params ? `?${new URLSearchParams(params)}` : "";
      let response: MotiveFetchResponse;
      try {
        response = await fetchImpl(`${baseUrl}${path}${query}`, {
          method: "GET",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${input.accessToken}`,
          },
          ...(signal ? { signal } : {}),
        });
      } catch (error) {
        throw new IntegrationError(
          "NETWORK_FAILURE",
          `Motive request failed: ${redactSecrets(
            error instanceof Error ? error.message : "network error",
          ).slice(0, 200)}`,
        );
      }

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        throw new IntegrationError(
          "INVALID_PAYLOAD",
          "Motive returned a non-JSON response.",
        );
      }

      return { status: response.status, headers: response.headers, body };
    },
  };
}

export function assertMotiveOk(
  status: number,
  what: string,
  retryAfterSeconds?: number | null,
): void {
  if (status >= 200 && status < 300) return;
  if (status === 401) {
    throw new IntegrationError(
      "AUTHENTICATION_FAILED",
      `Motive rejected credentials for ${what} (401). The OAuth token may be expired or lack the required scope.`,
    );
  }
  if (status === 403) {
    throw new IntegrationError(
      "AUTHORIZATION_FAILED",
      `Motive denied access for ${what} (403). The OAuth grant lacks the required read scope.`,
    );
  }
  if (status === 404) {
    throw new IntegrationError(
      "PROVIDER_ERROR",
      `Motive endpoint for ${what} was not found (404).`,
    );
  }
  if (status === 429) {
    const wait =
      retryAfterSeconds && retryAfterSeconds > 0
        ? ` Retry after ${retryAfterSeconds}s.`
        : " Retry after the provider's Retry-After window.";
    throw new IntegrationError(
      "RATE_LIMITED",
      `Motive rate limited ${what} (429).${wait}`,
      {
        retryAfterMs:
          retryAfterSeconds && retryAfterSeconds > 0
            ? retryAfterSeconds * 1000
            : undefined,
      },
    );
  }
  if (status >= 500) {
    throw new IntegrationError(
      "PROVIDER_UNAVAILABLE",
      `Motive is unavailable for ${what} (${status}).`,
    );
  }
  throw new IntegrationError(
    "PROVIDER_ERROR",
    `Motive request for ${what} failed with status ${status}.`,
  );
}

type MotiveCursorState = { entitiesAfter?: string | null };

function retryAfterSeconds(headers: {
  get(name: string): string | null;
}): number | null {
  const raw = headers.get("retry-after");
  if (!raw) return null;
  const seconds = Number.parseInt(raw, 10);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

function parseCursor(raw: string | null): MotiveCursorState {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return {
      entitiesAfter:
        typeof parsed["entitiesAfter"] === "string"
          ? parsed["entitiesAfter"]
          : null,
    };
  } catch {
    // An unreadable cursor is reset rather than bricking the integration;
    // entity upserts and signal dedupe keys make replays idempotent.
    return {};
  }
}

function requireAccessToken(
  credential: IntegrationCredentialPayload | null,
): string {
  if (!credential || credential.kind !== "OAUTH2") {
    throw new IntegrationError(
      "CREDENTIAL_UNAVAILABLE",
      "Motive requires an OAuth2 credential.",
    );
  }
  return credential.accessToken;
}

function resolveConfig(ctx: ConnectionContext): {
  baseUrl: string;
  locationsVersion: string;
  perPage: number;
  hosDaysBack: number;
  includeHos: boolean;
} {
  const config = ctx.config ?? {};
  const rawBaseUrl =
    typeof config.baseUrl === "string" && config.baseUrl.trim()
      ? config.baseUrl.trim()
      : MOTIVE_DEFAULT_BASE_URL;
  try {
    const parsed = new URL(rawBaseUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("bad protocol");
    }
  } catch {
    throw new IntegrationError(
      "VALIDATION_FAILURE",
      "Motive base URL is not a valid URL.",
    );
  }

  const locationsVersion =
    typeof config.locationsVersion === "string" &&
    (LOCATION_VERSIONS as readonly string[]).includes(config.locationsVersion)
      ? config.locationsVersion
      : "v1";

  const rawPerPage =
    typeof config.perPage === "number" && Number.isFinite(config.perPage)
      ? Math.floor(config.perPage)
      : DEFAULT_PER_PAGE;

  const rawHosDays =
    typeof config.hosDaysBack === "number" && Number.isFinite(config.hosDaysBack)
      ? Math.floor(config.hosDaysBack)
      : DEFAULT_HOS_DAYS_BACK;

  return {
    baseUrl: rawBaseUrl.replace(/\/+$/, ""),
    locationsVersion,
    perPage: Math.min(Math.max(rawPerPage, 1), MAX_PER_PAGE),
    hosDaysBack: Math.min(Math.max(rawHosDays, 1), 31),
    includeHos: config.includeHos !== false,
  };
}

/**
 * Motive list endpoints paginate with `page_no`/`per_page` (max 100) and
 * have no cursor. A page shorter than `per_page` is the last page; the
 * page and entry caps are the loop/safety protection.
 */
async function listAllPages(input: {
  client: MotiveClient;
  path: string;
  key: string;
  params?: Record<string, string>;
  what: string;
  perPage: number;
  signal?: AbortSignal;
}): Promise<unknown[]> {
  const all: unknown[] = [];
  for (let pageNo = 1; pageNo <= MAX_PAGES; pageNo += 1) {
    const params: Record<string, string> = {
      per_page: String(input.perPage),
      page_no: String(pageNo),
      ...(input.params ?? {}),
    };
    const result = await input.client.get(input.path, params, input.signal);
    assertMotiveOk(
      result.status,
      input.what,
      retryAfterSeconds(result.headers),
    );
    const entries = unwrapMotiveItems(result.body, input.key, input.what);
    all.push(...entries);
    if (entries.length < input.perPage) break;
    if (all.length > MAX_ENTRIES_PER_FEED) {
      throw new IntegrationError(
        "PROVIDER_ERROR",
        `Motive ${input.what} exceeded the sync safety limit.`,
      );
    }
  }
  return all;
}

function isoDaysAgo(days: number, from: Date): string {
  const date = new Date(from.getTime() - days * 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
}

export function createMotiveConnector(options?: {
  fetchImpl?: MotiveFetch;
  oauthFetchImpl?: OAuthFetch;
}): IntegrationConnector {
  const descriptor: ConnectorDescriptor = {
    key: MOTIVE_PROVIDER_KEY,
    displayName: "Motive",
    type: "GPS_TELEMATICS",
    description:
      "Motive (KeepTruckin) fleet connector. Syncs vehicles and drivers as " +
      "linked fleet entities and vehicle locations / HOS duty records as " +
      "operational signals via OAuth 2.0.",
    auth: {
      kinds: ["OAUTH2"],
      requiresCredential: true,
    },
    capabilities: {
      entities: ["TRUCK", "DRIVER"],
      initialSync: true,
      incrementalSync: true,
      polling: true,
      webhooks: false,
    },
  };

  function clientFor(ctx: ConnectionContext): MotiveClient {
    const config = resolveConfig(ctx);
    const accessToken = requireAccessToken(ctx.credential);
    return createMotiveClient({
      baseUrl: config.baseUrl,
      accessToken,
      fetchImpl: options?.fetchImpl,
    });
  }

  return {
    descriptor,

    async verifyConnection(ctx: ConnectionContext): Promise<ConnectionCheck> {
      try {
        const client = clientFor(ctx);
        const result = await client.get("/v1/vehicles", { per_page: "1" });
        assertMotiveOk(result.status, "connection check");
        unwrapMotiveItems(result.body, "vehicles", "connection check");
        return {
          ok: true,
          detail: "Connected to Motive. Vehicle read access verified.",
        };
      } catch (error) {
        return {
          ok: false,
          detail:
            error instanceof Error
              ? redactSecrets(error.message).slice(0, 300)
              : "Connection check failed.",
        };
      }
    },

    async fetchChanges(ctx: SyncContext): Promise<FetchResult> {
      const config = resolveConfig(ctx);
      const client = clientFor(ctx);
      const entities: NormalizedEntity[] = [];
      const signals: ConnectorSignal[] = [];
      const warnings: ConnectorFeedWarning[] = [];
      const cursorState = parseCursor(ctx.cursor);
      const syncStartedAt = new Date().toISOString();

      // Fleet entity snapshots (checksum-idempotent upserts downstream).
      // Vehicles support `updated_after` (documented); users accept the
      // same param harmlessly if unsupported. A malformed record is
      // skipped rather than failing the whole sync.
      const entitiesParams: Record<string, string> = cursorState.entitiesAfter
        ? { updated_after: cursorState.entitiesAfter }
        : {};
      const mapSafe = (raw: unknown, map: (v: unknown) => NormalizedEntity) => {
        try {
          entities.push(map(raw));
        } catch {
          // Invalid provider record: dropped, never partially persisted.
        }
      };

      const vehicles = await listAllPages({
        client,
        path: "/v1/vehicles",
        key: "vehicles",
        params: entitiesParams,
        what: "vehicles",
        perPage: config.perPage,
        signal: ctx.signal,
      });
      for (const raw of vehicles) mapSafe(raw, mapMotiveVehicle);

      const users = await listAllPages({
        client,
        path: "/v1/users",
        key: "users",
        params: entitiesParams,
        what: "users",
        perPage: config.perPage,
        signal: ctx.signal,
      });
      for (const raw of users) {
        if (!isMotiveDriverEntry(raw)) continue;
        mapSafe(raw, mapMotiveDriver);
      }

      // Vehicle locations are a current-state snapshot feed (not a cursor
      // feed), so every sync drains all pages and no cursor is persisted.
      const locations = await listAllPages({
        client,
        path: `/${config.locationsVersion}/vehicle_locations`,
        key: "vehicles",
        what: "vehicle locations",
        perPage: config.perPage,
        signal: ctx.signal,
      });
      signals.push(...extractMotiveLocationSignals(locations));

      // HOS daily duty records require a bounded date window. A failure on
      // this feed (e.g. 403 when the grant lacks hos_logs.hours_of_service)
      // is non-fatal: it is reported as a feed warning so the rest of the
      // sync still succeeds and is recorded as partial.
      if (config.includeHos) {
        try {
          const now = new Date();
          const hosEntries = await listAllPages({
            client,
            path: "/v1/hours_of_service",
            key: "hours_of_services",
            params: {
              start_date: isoDaysAgo(config.hosDaysBack, now),
              end_date: now.toISOString().slice(0, 10),
            },
            what: "hours of service",
            perPage: config.perPage,
            signal: ctx.signal,
          });
          const observedAt = new Date().toISOString();
          signals.push(...extractMotiveHosSignals(hosEntries, observedAt));
        } catch (error) {
          const safe = toSafeIntegrationError(error);
          warnings.push({
            feed: "hours-of-service",
            code: safe.code,
            message: safe.message,
          });
        }
      }

      if (signals.length > MAX_SIGNALS_PER_SYNC) {
        throw new IntegrationError(
          "PROVIDER_ERROR",
          "Motive signal count exceeded the sync safety limit.",
        );
      }

      return {
        entities,
        signals,
        warnings: warnings.length > 0 ? warnings : undefined,
        nextCursor: JSON.stringify({ entitiesAfter: syncStartedAt }),
      };
    },

    oauth: createMotiveOAuthHandlers({ fetchImpl: options?.oauthFetchImpl }),
  };
}

export const motiveConnector = createMotiveConnector();
