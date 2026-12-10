import assert from "node:assert/strict";
import test from "node:test";
import {
  createMotiveConnector,
  assertMotiveOk,
  MOTIVE_PROVIDER_KEY,
} from "../src/integrations/connectors/motive.ts";
import {
  extractMotiveHosSignals,
  extractMotiveLocationSignals,
  isMotiveDriverEntry,
  mapMotiveDriver,
  mapMotiveVehicle,
  motiveFleetEntityExtractor,
  unwrapMotiveItems,
} from "../src/integrations/connectors/motive-normalize.ts";
import {
  createMotiveOAuthHandlers,
  getMotiveOAuthConfig,
  isMotiveOAuthConfigured,
} from "../src/integrations/connectors/motive-oauth.ts";
import { IntegrationError } from "../src/integrations/errors.ts";

const TOKEN = "test-token-not-real";

const MOTIVE_OAUTH_ENV = [
  "MOTIVE_OAUTH_CLIENT_ID",
  "MOTIVE_OAUTH_CLIENT_SECRET",
  "MOTIVE_OAUTH_AUTHORIZE_URL",
  "MOTIVE_OAUTH_TOKEN_URL",
  "MOTIVE_OAUTH_REVOKE_URL",
  "MOTIVE_OAUTH_SCOPES",
  "MOTIVE_OAUTH_REDIRECT_URI",
];

function clearMotiveOAuthEnv() {
  for (const key of MOTIVE_OAUTH_ENV) delete process.env[key];
}

function setMotiveOAuthEnv() {
  clearMotiveOAuthEnv();
  process.env.MOTIVE_OAUTH_CLIENT_ID = "motive-client-id";
  process.env.MOTIVE_OAUTH_CLIENT_SECRET = "motive-client-secret";
}

function jsonResponse(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (n) => headers[n.toLowerCase()] ?? null },
    json: async () => body,
  };
}

// Documented Motive response envelopes: each list endpoint wraps records
// in {<key>: [{<recordKey>: {...}}]}.
const vehicleEntry = {
  vehicle: {
    id: 998707,
    number: "T-100",
    year: "2019",
    make: "Freightliner",
    model: "Cascadia",
    vin: "3AKJHHDR9KSKL1234",
    status: "active",
    ifta: true,
    license_plate_number: "ABC123",
    license_plate_state: "CA",
  },
};

const driverEntry = {
  user: {
    id: 4559226,
    email: "driver@example.com",
    first_name: "Jane",
    last_name: "Driver",
    phone: "(555) 123-4567",
    role: "driver",
    status: "active",
  },
};

const adminEntry = {
  user: {
    id: 1,
    first_name: "Admin",
    last_name: "User",
    role: "admin",
    status: "active",
  },
};

const locationEntry = {
  vehicle: {
    id: 998707,
    number: "T-100",
    current_location: {
      lat: 34.0522,
      lon: -118.2437,
      bearing: 90,
      located_at: "2026-03-01T12:00:00Z",
      city: "Los Angeles",
      state: "CA",
      kph: 0,
      vehicle_state: "off",
      current_location: "123 Main St, Los Angeles, CA",
    },
  },
};

const hosEntry = {
  hours_of_service: {
    id: 11,
    date: "2026-03-01",
    off_duty_duration: 28800,
    on_duty_duration: 14400,
    sleeper_duration: 0,
    driving_duration: 28800,
    waiting_duration: 3600,
    driver: { id: 4559226, first_name: "Jane", last_name: "Driver" },
  },
};

const CTX = {
  organizationId: "org-1",
  integrationId: "int-1",
  providerKey: MOTIVE_PROVIDER_KEY,
  config: {},
  credential: { kind: "OAUTH2", accessToken: TOKEN, refreshToken: "rt" },
};

function connectorWith(routes) {
  const calls = [];
  const connector = createMotiveConnector({
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      const parsed = new URL(url);
      const key = `${init.method} ${parsed.pathname}`;
      const handler = routes[key];
      if (!handler) return jsonResponse(404, { error: "not found" });
      return handler(parsed, init);
    },
  });
  return { connector, calls };
}

function syncCtx(cursor = null) {
  return { ...CTX, cursor, trigger: "INITIAL", initiatedByUserId: "user-1" };
}

function pageOf(key, entries) {
  return jsonResponse(200, { [key]: entries });
}

// Routes covering one full sync: entities + locations + HOS.
function fullSyncRoutes(overrides = {}) {
  return {
    "GET /v1/vehicles": () => pageOf("vehicles", [vehicleEntry]),
    "GET /v1/users": () => pageOf("users", [driverEntry, adminEntry]),
    "GET /v1/vehicle_locations": () =>
      pageOf("vehicles", [locationEntry]),
    "GET /v1/hours_of_service": () =>
      pageOf("hours_of_services", [hosEntry]),
    ...overrides,
  };
}

test("descriptor: GPS_TELEMATICS, OAuth2-only, polling entities", () => {
  const { connector } = connectorWith({});
  const d = connector.descriptor;
  assert.equal(d.key, "motive");
  assert.equal(d.type, "GPS_TELEMATICS");
  assert.deepEqual(d.auth.kinds, ["OAUTH2"]);
  assert.equal(d.auth.requiresCredential, true);
  assert.deepEqual(d.capabilities.entities, ["TRUCK", "DRIVER"]);
  assert.equal(d.capabilities.polling, true);
  assert.equal(d.capabilities.webhooks, false);
});

test("client sends bearer auth and never leaks token in errors", async () => {
  const { connector, calls } = connectorWith({
    "GET /v1/vehicles": () => jsonResponse(500, {}),
  });
  const ctx = { ...CTX, credential: null };
  const check = await connector.verifyConnection?.(ctx);
  assert.equal(check.ok, false);
  assert.ok(!check.detail.includes(TOKEN));

  const authed = connectorWith(fullSyncRoutes());
  await authed.connector.fetchChanges(syncCtx());
  assert.ok(
    authed.calls.every(
      (c) => c.init.headers.Authorization === `Bearer ${TOKEN}`,
    ),
  );

  const failing = connectorWith({
    "GET /v1/vehicles": () => jsonResponse(401, {}),
  });
  await assert.rejects(
    failing.connector.fetchChanges(syncCtx()),
    (error) => {
      assert.ok(error instanceof IntegrationError);
      assert.equal(error.code, "AUTHENTICATION_FAILED");
      assert.ok(!error.message.includes(TOKEN));
      return true;
    },
  );
});

test("verifyConnection succeeds and reports safe detail", async () => {
  const { connector } = connectorWith(fullSyncRoutes());
  const check = await connector.verifyConnection?.(CTX);
  assert.equal(check.ok, true);
  assert.match(check.detail, /Vehicle read access verified/);
});

test("fetchChanges: TRUCK+DRIVER entities, location + HOS signals, cursor", async () => {
  const { connector, calls } = connectorWith(fullSyncRoutes());
  const result = await connector.fetchChanges(syncCtx());

  const trucks = result.entities.filter((e) => e.kind === "TRUCK");
  const drivers = result.entities.filter((e) => e.kind === "DRIVER");
  assert.equal(trucks.length, 1);
  assert.equal(trucks[0].externalId, "998707");
  assert.equal(drivers.length, 1);
  assert.equal(drivers[0].externalId, "4559226");
  // Admin user must not become a DRIVER entity.
  assert.ok(!result.entities.some((e) => e.externalId === "1"));

  const loc = result.signals.find((s) => s.signalKind === "VEHICLE_LOCATION");
  assert.ok(loc);
  assert.equal(loc.subjectKind, "TRUCK");
  assert.equal(loc.subjectExternalId, "998707");
  assert.equal(loc.sourceTimestamp, "2026-03-01T12:00:00Z");
  assert.equal(loc.value.latitude, 34.0522);

  const hos = result.signals.find((s) => s.signalKind === "DRIVER_DUTY_STATUS");
  assert.ok(hos);
  assert.equal(hos.subjectExternalId, "4559226");
  assert.equal(hos.value.drivingDurationSeconds, 28800);
  assert.equal(hos.value.date, "2026-03-01");

  const cursor = JSON.parse(result.nextCursor);
  assert.ok(typeof cursor.entitiesAfter === "string");

  // Bearer header present on every call.
  assert.ok(calls.every((c) => c.init.headers.Authorization === `Bearer ${TOKEN}`));
});

test("second sync sends updated_after from stored cursor", async () => {
  const seen = [];
  const routes = fullSyncRoutes({
    "GET /v1/vehicles": (url) => {
      seen.push(url.searchParams.get("updated_after"));
      return pageOf("vehicles", [vehicleEntry]);
    },
  });
  const { connector } = connectorWith(routes);
  const first = await connector.fetchChanges(syncCtx());
  const cursor = JSON.parse(first.nextCursor);
  await connector.fetchChanges(syncCtx(first.nextCursor));
  assert.equal(seen[0], null);
  assert.equal(seen[1], cursor.entitiesAfter);
});

test("entity pagination drains pages until a short page", async () => {
  const many = Array.from({ length: 100 }, (_, i) => ({
    vehicle: { ...vehicleEntry.vehicle, id: 1000 + i, number: `T-${i}` },
  }));
  const pages = [];
  const routes = fullSyncRoutes({
    "GET /v1/vehicles": (url) => {
      const page = Number(url.searchParams.get("page_no"));
      pages.push(page);
      return pageOf("vehicles", page === 1 ? many : [vehicleEntry]);
    },
  });
  const { connector } = connectorWith(routes);
  // perPage default is 100; page 1 full → page 2 short → stop.
  const result = await connector.fetchChanges(syncCtx());
  assert.deepEqual(pages, [1, 2]);
  assert.equal(
    result.entities.filter((e) => e.kind === "TRUCK").length,
    101,
  );
});

test("repeated sync is idempotent: same externalIds and dedupeKeys", async () => {
  const { connector } = connectorWith(fullSyncRoutes());
  const a = await connector.fetchChanges(syncCtx());
  const b = await connector.fetchChanges(syncCtx(a.nextCursor));
  const ids = (r) => r.entities.map((e) => `${e.kind}:${e.externalId}`).sort();
  assert.deepEqual(ids(a), ids(b));
  const keys = (r) =>
    r.signals.map((s) => s.dedupeKey ?? `${s.subjectExternalId}|${s.signalKind}|${s.sourceTimestamp}`).sort();
  // Location signal dedupeKey includes located_at so identical payloads dedupe.
  assert.deepEqual(keys(a).filter((k) => k.includes("VEHICLE_LOCATION")), keys(b).filter((k) => k.includes("VEHICLE_LOCATION")));
});

test("HOS feed failure is a non-fatal warning; other feeds still sync", async () => {
  const { connector } = connectorWith(
    fullSyncRoutes({
      "GET /v1/hours_of_service": () => jsonResponse(403, {}),
    }),
  );
  const result = await connector.fetchChanges(syncCtx());
  assert.equal(result.warnings.length, 1);
  assert.equal(result.warnings[0].feed, "hours-of-service");
  assert.ok(result.entities.length > 0);
  assert.ok(result.signals.some((s) => s.signalKind === "VEHICLE_LOCATION"));
});

test("locations feed failure is fatal (core feed)", async () => {
  const { connector } = connectorWith(
    fullSyncRoutes({
      "GET /v1/vehicle_locations": () => jsonResponse(401, {}),
    }),
  );
  await assert.rejects(connector.fetchChanges(syncCtx()), (error) => {
    assert.equal(error.code, "AUTHENTICATION_FAILED");
    return true;
  });
});

test("error mapping: 401/403/429/5xx become safe IntegrationErrors", () => {
  assert.throws(() => assertMotiveOk(401, "x"), /AUTHENTICATION_FAILED|rejected credentials/);
  assert.throws(() => assertMotiveOk(403, "x"), /denied access/);
  assert.throws(() => assertMotiveOk(429, "x"), /rate limited/);
  assert.throws(() => assertMotiveOk(503, "x"), /unavailable/);
  assert.throws(() => assertMotiveOk(418, "x"), /failed with status 418/);
  assert.doesNotThrow(() => assertMotiveOk(200, "x"));
});

test("missing or non-OAuth2 credential rejected safely", async () => {
  const { connector } = connectorWith(fullSyncRoutes());
  for (const credential of [null, { kind: "API_KEY", apiKey: "x".repeat(12) }]) {
    await assert.rejects(
      connector.fetchChanges({ ...syncCtx(), credential }),
      (error) => {
        assert.equal(error.code, "CREDENTIAL_UNAVAILABLE");
        assert.ok(!error.message.includes(TOKEN));
        return true;
      },
    );
  }
});

test("malformed records are skipped, not fatal", async () => {
  const { connector } = connectorWith(
    fullSyncRoutes({
      "GET /v1/vehicles": () =>
        pageOf("vehicles", [{ vehicle: { number: "no-id" } }, vehicleEntry]),
      "GET /v1/vehicle_locations": () =>
        pageOf("vehicles", [
          { vehicle: { id: 1, current_location: { lat: 999, lon: 0, located_at: "t" } } },
          locationEntry,
        ]),
    }),
  );
  const result = await connector.fetchChanges(syncCtx());
  assert.equal(result.entities.filter((e) => e.kind === "TRUCK").length, 1);
  assert.equal(
    result.signals.filter((s) => s.signalKind === "VEHICLE_LOCATION").length,
    1,
  );
});

test("normalizer: vehicle maps only present fields", () => {
  const entity = mapMotiveVehicle(vehicleEntry);
  assert.equal(entity.kind, "TRUCK");
  assert.equal(entity.externalId, "998707");
  assert.equal(entity.data.number, "T-100");
  assert.equal(entity.data.vin, "3AKJHHDR9KSKL1234");
  assert.equal(entity.data.licensePlate, "ABC123");
  const sparse = mapMotiveVehicle({ vehicle: { id: 5 } });
  assert.equal(sparse.externalId, "5");
  assert.deepEqual(sparse.data, {});
  assert.throws(() => mapMotiveVehicle({ vehicle: {} }), IntegrationError);
});

test("normalizer: driver maps name parts and filters by role", () => {
  const entity = mapMotiveDriver(driverEntry);
  assert.equal(entity.kind, "DRIVER");
  assert.equal(entity.externalId, "4559226");
  assert.equal(entity.data.name, "Jane Driver");
  assert.equal(entity.data.role, "driver");
  assert.equal(isMotiveDriverEntry(driverEntry), true);
  assert.equal(isMotiveDriverEntry(adminEntry), false);
});

test("location signals skip invalid coordinates and missing timestamps", () => {
  const signals = extractMotiveLocationSignals([
    { vehicle: { id: 1, current_location: { lat: 200, lon: 0, located_at: "t" } } },
    { vehicle: { id: 2, current_location: { lat: 1, lon: 2 } } },
    locationEntry,
  ]);
  assert.equal(signals.length, 1);
  assert.equal(signals[0].subjectExternalId, "998707");
  assert.equal(signals[0].dedupeKey, "998707|VEHICLE_LOCATION|2026-03-01T12:00:00Z");
});

test("HOS signals carry documented duration fields only", () => {
  const signals = extractMotiveHosSignals([hosEntry], "2026-03-01T13:00:00Z");
  assert.equal(signals.length, 1);
  assert.equal(signals[0].signalKind, "DRIVER_DUTY_STATUS");
  assert.equal(signals[0].subjectExternalId, "4559226");
  assert.equal(signals[0].value.offDutyDurationSeconds, 28800);
  assert.equal(signals[0].dedupeKey, "4559226|DRIVER_DUTY_STATUS|2026-03-01");
  assert.deepEqual(extractMotiveHosSignals([], "x"), []);
});

test("unwrapMotiveItems rejects non-list shapes", () => {
  assert.throws(() => unwrapMotiveItems({}, "vehicles", "x"), IntegrationError);
  assert.deepEqual(unwrapMotiveItems({ vehicles: [] }, "vehicles", "x"), []);
});

test("fleet extractor: deterministic truck/driver matching keys", () => {
  const truck = motiveFleetEntityExtractor({
    entityKind: "TRUCK",
    payload: { number: "T-100", vin: "VIN123" },
  });
  assert.deepEqual(truck, { kind: "TRUCK", unitNumber: "T-100", vin: "VIN123" });
  const driver = motiveFleetEntityExtractor({
    entityKind: "DRIVER",
    payload: { licenseNumber: "D-9" },
  });
  assert.deepEqual(driver, { kind: "DRIVER", licenseNumber: "D-9" });
  // Mirrors Samsara: returns a match shell with null keys when nothing
  // matchable is present; the linker treats all-null keys as no-match.
  assert.deepEqual(
    motiveFleetEntityExtractor({ entityKind: "DRIVER", payload: {} }),
    { kind: "DRIVER", licenseNumber: null },
  );
  assert.equal(motiveFleetEntityExtractor({ entityKind: "LOAD", payload: {} }), null);
});

// --- OAuth adapter ---

test("motive oauth: unconfigured env fails closed", () => {
  clearMotiveOAuthEnv();
  assert.equal(isMotiveOAuthConfigured(), false);
  assert.equal(getMotiveOAuthConfig(), null);
  const handlers = createMotiveOAuthHandlers();
  assert.equal(handlers.isConfigured(), false);
  assert.throws(() => handlers.buildAuthorizationUrl({
    redirectUri: "https://app.example.com/cb",
    state: "s",
    ctx: CTX,
  }), IntegrationError);
});

test("motive oauth: defaults use documented endpoints and read scopes", () => {
  setMotiveOAuthEnv();
  const config = getMotiveOAuthConfig();
  assert.equal(config.authorizeUrl, "https://gomotive.com/oauth/authorize");
  assert.equal(config.tokenUrl, "https://keeptruckin.com/oauth/token");
  assert.deepEqual(config.scopes, [
    "vehicles.read",
    "users.read",
    "locations.vehicle_locations_list",
    "hos_logs.hours_of_service",
  ]);
});

test("motive oauth: authorization url carries client, redirect, state, scopes", () => {
  setMotiveOAuthEnv();
  const handlers = createMotiveOAuthHandlers();
  const url = new URL(
    handlers.buildAuthorizationUrl({
      redirectUri: "https://staging.example.com/api/integrations/oauth/motive/callback",
      state: "signed-state",
      ctx: CTX,
    }),
  );
  assert.equal(url.origin + url.pathname, "https://gomotive.com/oauth/authorize");
  assert.equal(url.searchParams.get("client_id"), "motive-client-id");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("state"), "signed-state");
  assert.equal(url.searchParams.get("scope"), config_scopes());
  function config_scopes() {
    return "vehicles.read users.read locations.vehicle_locations_list hos_logs.hours_of_service";
  }
});

test("motive oauth: env overrides for urls, scopes, redirect", () => {
  setMotiveOAuthEnv();
  process.env.MOTIVE_OAUTH_AUTHORIZE_URL = "https://auth.example.com/a";
  process.env.MOTIVE_OAUTH_TOKEN_URL = "https://auth.example.com/t";
  process.env.MOTIVE_OAUTH_SCOPES = "vehicles.read";
  process.env.MOTIVE_OAUTH_REDIRECT_URI = "https://registered.example.com/cb";
  const config = getMotiveOAuthConfig();
  assert.equal(config.authorizeUrl, "https://auth.example.com/a");
  assert.equal(config.tokenUrl, "https://auth.example.com/t");
  assert.deepEqual(config.scopes, ["vehicles.read"]);
  assert.equal(config.redirectUri, "https://registered.example.com/cb");
});

test("motive oauth: code exchange posts standard grant without leaking secrets", async () => {
  setMotiveOAuthEnv();
  const bodies = [];
  const handlers = createMotiveOAuthHandlers({
    fetchImpl: async (url, init) => {
      bodies.push({ url, body: init.body });
      return jsonResponse(200, {
        access_token: "access-token-1",
        refresh_token: "refresh-token-1",
        expires_in: 3600,
        token_type: "Bearer",
      });
    },
  });
  const tokens = await handlers.exchangeCode({
    code: "auth-code-1",
    redirectUri: "https://app.example.com/cb",
    ctx: CTX,
  });
  assert.equal(tokens.accessToken, "access-token-1");
  assert.equal(tokens.refreshToken, "refresh-token-1");
  const body = new URLSearchParams(bodies[0].body);
  assert.equal(body.get("grant_type"), "authorization_code");
  assert.equal(body.get("code"), "auth-code-1");
  assert.equal(body.get("client_id"), "motive-client-id");
  assert.equal(body.get("client_secret"), "motive-client-secret");
  assert.equal(bodies[0].url, "https://keeptruckin.com/oauth/token");
});

test("motive oauth: refresh uses refresh_token grant", async () => {
  setMotiveOAuthEnv();
  const bodies = [];
  const handlers = createMotiveOAuthHandlers({
    fetchImpl: async (url, init) => {
      bodies.push(init.body);
      return jsonResponse(200, { access_token: "access-token-2", expires_in: 3600 });
    },
  });
  const tokens = await handlers.refreshToken({ refreshToken: "rt-1", ctx: CTX });
  assert.equal(tokens.accessToken, "access-token-2");
  const body = new URLSearchParams(bodies[0]);
  assert.equal(body.get("grant_type"), "refresh_token");
  assert.equal(body.get("refresh_token"), "rt-1");
});

test("motive oauth: token endpoint errors surface safely", async () => {
  setMotiveOAuthEnv();
  const handlers = createMotiveOAuthHandlers({
    fetchImpl: async () => jsonResponse(400, { error: "invalid_grant" }),
  });
  await assert.rejects(
    handlers.exchangeCode({ code: "bad", redirectUri: "https://x/cb", ctx: CTX }),
    (error) => {
      assert.ok(error instanceof IntegrationError);
      assert.ok(!error.message.includes("motive-client-secret"));
      return true;
    },
  );
});
