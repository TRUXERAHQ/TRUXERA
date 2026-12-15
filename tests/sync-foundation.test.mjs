import assert from "node:assert/strict";
import test from "node:test";
import {
  backoffDelayMs,
  executeWithRetry,
  retryDelayMs,
} from "../src/integrations/retry.ts";
import {
  IntegrationError,
  toSafeIntegrationError,
} from "../src/integrations/errors.ts";
import { isIntegrationDueForScheduledSync } from "../src/integrations/scheduler.ts";
import { runIntegrationSync } from "../src/integrations/sync.ts";
import { materializeExternalRecords } from "../src/integrations/materialize/materializer.ts";
import {
  samsaraFleetMapper,
  motiveFleetMapper,
} from "../src/integrations/materialize/fleet.ts";

const ORG = "org-1";
const INT = "int-1";
const PROVIDER = "samsara";

function recordingSleep() {
  const delays = [];
  return {
    delays,
    sleep: async (ms) => {
      delays.push(ms);
    },
  };
}

// ---------- Retry executor ----------

test("retry: succeeds on first attempt without sleeping", async () => {
  const { delays, sleep } = recordingSleep();
  let calls = 0;
  const result = await executeWithRetry(
    async () => {
      calls += 1;
      return "ok";
    },
    { maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 1000, sleep },
  );
  assert.equal(result, "ok");
  assert.equal(calls, 1);
  assert.deepEqual(delays, []);
});

test("retry: retryable error retries with exponential backoff then succeeds", async () => {
  const { delays, sleep } = recordingSleep();
  let calls = 0;
  const result = await executeWithRetry(
    async () => {
      calls += 1;
      if (calls < 3) {
        throw new IntegrationError("PROVIDER_UNAVAILABLE", "provider down");
      }
      return "ok";
    },
    { maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 10_000, sleep },
  );
  assert.equal(result, "ok");
  assert.equal(calls, 3);
  assert.deepEqual(delays, [100, 200]);
});

test("retry: backoff is bounded by maxDelayMs", () => {
  const policy = { baseDelayMs: 1000, maxDelayMs: 5000 };
  assert.equal(backoffDelayMs(policy, 2), 1000);
  assert.equal(backoffDelayMs(policy, 3), 2000);
  assert.equal(backoffDelayMs(policy, 4), 4000);
  assert.equal(backoffDelayMs(policy, 5), 5000);
  assert.equal(backoffDelayMs(policy, 10), 5000);
});

test("retry: Retry-After hint is respected and capped", () => {
  const policy = { baseDelayMs: 100, maxDelayMs: 5000 };
  const rateLimited = new IntegrationError("RATE_LIMITED", "slow down", {
    retryAfterMs: 30_000,
  });
  // Retry-After exceeds backoff → honored, but capped at maxDelayMs.
  assert.equal(retryDelayMs(policy, 2, rateLimited), 5000);
  const smallHint = new IntegrationError("RATE_LIMITED", "slow down", {
    retryAfterMs: 250,
  });
  // Hint larger than backoff (100) but under cap → used.
  assert.equal(retryDelayMs(policy, 2, smallHint), 250);
  // No hint → pure exponential backoff.
  assert.equal(
    retryDelayMs(policy, 3, new IntegrationError("NETWORK_FAILURE", "x")),
    200,
  );
});

test("retry: permanent errors are never retried", async () => {
  const { delays, sleep } = recordingSleep();
  let calls = 0;
  await assert.rejects(
    executeWithRetry(
      async () => {
        calls += 1;
        throw new IntegrationError("AUTHENTICATION_FAILED", "bad token");
      },
      { maxAttempts: 5, baseDelayMs: 10, maxDelayMs: 100, sleep },
    ),
    (error) => error.code === "AUTHENTICATION_FAILED",
  );
  assert.equal(calls, 1);
  assert.deepEqual(delays, []);
});

test("retry: exhausted attempts throw the last error unchanged", async () => {
  const { delays, sleep } = recordingSleep();
  let calls = 0;
  await assert.rejects(
    executeWithRetry(
      async () => {
        calls += 1;
        throw new IntegrationError("RATE_LIMITED", `attempt ${calls}`);
      },
      { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 100, sleep },
    ),
    (error) => error.code === "RATE_LIMITED" && error.message === "attempt 3",
  );
  assert.equal(calls, 3);
  assert.deepEqual(delays, [10, 20]);
});

test("retry: non-IntegrationError failures are not retried", async () => {
  let calls = 0;
  await assert.rejects(
    executeWithRetry(
      async () => {
        calls += 1;
        throw new Error("unexpected");
      },
      { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 10, sleep: async () => {} },
    ),
    /unexpected/,
  );
  assert.equal(calls, 1);
});

test("retry: secrets in provider errors stay redacted through safe errors", () => {
  const error = new IntegrationError(
    "PROVIDER_ERROR",
    "failed with api_key=supersecretvalue123",
  );
  const safe = toSafeIntegrationError(error);
  assert.equal(safe.retryable, true);
  assert.ok(!safe.message.includes("supersecretvalue123"));
});

// ---------- Scheduler eligibility ----------

const pollingConnector = {
  descriptor: { capabilities: { polling: true } },
};
const nonPollingConnector = {
  descriptor: { capabilities: { polling: false } },
};

function candidate(overrides = {}) {
  return {
    integrationId: "int-1",
    organizationId: ORG,
    providerKey: PROVIDER,
    status: "CONNECTED",
    lastSyncAt: null,
    hasRunningSync: false,
    ...overrides,
  };
}

test("scheduler: connected polling integration past interval is due", () => {
  const now = new Date("2026-02-01T12:00:00Z");
  const decision = isIntegrationDueForScheduledSync({
    candidate: candidate({
      lastSyncAt: new Date("2026-02-01T11:00:00Z"),
    }),
    connector: pollingConnector,
    intervalMinutes: 30,
    now,
  });
  assert.deepEqual(decision, { due: true });
});

test("scheduler: interval not elapsed skips", () => {
  const now = new Date("2026-02-01T12:00:00Z");
  const decision = isIntegrationDueForScheduledSync({
    candidate: candidate({
      lastSyncAt: new Date("2026-02-01T11:45:00Z"),
    }),
    connector: pollingConnector,
    intervalMinutes: 30,
    now,
  });
  assert.equal(decision.due, false);
  assert.equal(decision.reason, "interval not elapsed");
});

test("scheduler: never-synced connected integration is due immediately", () => {
  const decision = isIntegrationDueForScheduledSync({
    candidate: candidate({ lastSyncAt: null }),
    connector: pollingConnector,
    intervalMinutes: 30,
    now: new Date(),
  });
  assert.deepEqual(decision, { due: true });
});

test("scheduler: disconnected and in-flight statuses are skipped", () => {
  for (const status of [
    "DISCONNECTED",
    "CONNECTING",
    "SYNCING",
    "ERROR",
  ]) {
    const decision = isIntegrationDueForScheduledSync({
      candidate: candidate({ status }),
      connector: pollingConnector,
      intervalMinutes: 30,
      now: new Date(),
    });
    assert.equal(decision.due, false, status);
  }
});

test("scheduler: degraded integration remains eligible", () => {
  const decision = isIntegrationDueForScheduledSync({
    candidate: candidate({ status: "DEGRADED", lastSyncAt: null }),
    connector: pollingConnector,
    intervalMinutes: 30,
    now: new Date(),
  });
  assert.deepEqual(decision, { due: true });
});

test("scheduler: non-polling connector and missing interval are skipped", () => {
  const base = { candidate: candidate(), now: new Date() };
  assert.equal(
    isIntegrationDueForScheduledSync({
      ...base,
      connector: nonPollingConnector,
      intervalMinutes: 30,
    }).due,
    false,
  );
  assert.equal(
    isIntegrationDueForScheduledSync({
      ...base,
      connector: pollingConnector,
      intervalMinutes: null,
    }).due,
    false,
  );
  assert.equal(
    isIntegrationDueForScheduledSync({
      ...base,
      connector: null,
      intervalMinutes: 30,
    }).due,
    false,
  );
});

test("scheduler: running sync blocks overlap", () => {
  const decision = isIntegrationDueForScheduledSync({
    candidate: candidate({ hasRunningSync: true, lastSyncAt: null }),
    connector: pollingConnector,
    intervalMinutes: 30,
    now: new Date(),
  });
  assert.equal(decision.due, false);
  assert.equal(decision.reason, "sync already running");
});

// ---------- Sync-level retry through runIntegrationSync ----------

function createMockBackend() {
  const runs = [];
  const records = new Map();
  const cursors = [];
  return {
    runs,
    records,
    cursors,
    backend: {
      async beginSyncRun(input) {
        const run = { id: `run-${runs.length + 1}`, ...input, status: "RUNNING" };
        runs.push(run);
        return run;
      },
      async finishSyncRun(input) {
        const run = runs.find((r) => r.id === input.runId);
        Object.assign(run, input, { status: input.status });
      },
      async upsertExternalRecord(input) {
        const key = `${input.providerKey}::${input.entityKind}::${input.externalId}`;
        const existing = records.get(key);
        if (!existing) {
          records.set(key, input);
          return { outcome: "created" };
        }
        if (existing.checksum === input.checksum) {
          return { outcome: "unchanged" };
        }
        records.set(key, input);
        return { outcome: "updated" };
      },
      async setSyncCursor(input) {
        cursors.push(input);
      },
    },
  };
}

function retryableConnector(fetchChanges) {
  return {
    descriptor: {
      key: "retry-tms",
      displayName: "Retry TMS",
      type: "TMS",
      auth: { kinds: [], requiresCredential: false },
      capabilities: {
        entities: ["LOAD"],
        initialSync: true,
        incrementalSync: true,
        polling: true,
        webhooks: false,
      },
    },
    fetchChanges,
  };
}

test("sync: retryable fetch failure is retried and final success recorded", async () => {
  const { backend, runs, cursors } = createMockBackend();
  const { delays, sleep } = recordingSleep();
  let fetchCalls = 0;
  const connector = retryableConnector(async () => {
    fetchCalls += 1;
    if (fetchCalls === 1) {
      throw new IntegrationError("PROVIDER_UNAVAILABLE", "upstream 503");
    }
    return {
      entities: [{ kind: "LOAD", externalId: "L-1", data: {} }],
      nextCursor: "c1",
    };
  });

  const outcome = await runIntegrationSync({
    connector,
    backend,
    organizationId: ORG,
    integrationId: INT,
    providerKey: "retry-tms",
    config: {},
    credential: null,
    trigger: "SCHEDULED",
    cursor: null,
    retry: { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 100, sleep },
  });

  assert.equal(fetchCalls, 2);
  assert.equal(outcome.status, "SUCCEEDED");
  assert.equal(outcome.recordsCreated, 1);
  assert.deepEqual(delays, [10]);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].status, "SUCCEEDED");
  assert.equal(cursors.at(-1).status, "CONNECTED");
  assert.equal(cursors.at(-1).consecutiveFailures, 0);
});

test("sync: exhausted retries record a single FAILED run and failure state", async () => {
  const { backend, runs, cursors } = createMockBackend();
  const { delays, sleep } = recordingSleep();
  let fetchCalls = 0;
  const connector = retryableConnector(async () => {
    fetchCalls += 1;
    throw new IntegrationError("RATE_LIMITED", "429 slow down", {
      retryAfterMs: 5,
    });
  });

  const outcome = await runIntegrationSync({
    connector,
    backend,
    organizationId: ORG,
    integrationId: INT,
    providerKey: "retry-tms",
    config: {},
    credential: null,
    trigger: "SCHEDULED",
    cursor: null,
    retry: { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 100, sleep },
  });

  assert.equal(fetchCalls, 3);
  assert.equal(outcome.status, "FAILED");
  assert.equal(outcome.error.code, "RATE_LIMITED");
  assert.equal(runs.length, 1);
  assert.equal(runs[0].status, "FAILED");
  assert.equal(cursors.at(-1).status, "ERROR");
  assert.equal(cursors.at(-1).consecutiveFailures, 1);
  // Delays: attempt1→2 uses max(backoff 10, retryAfter 5)=10; attempt2→3 uses max(20,5)=20.
  assert.deepEqual(delays, [10, 20]);
});

test("sync: permanent failure does not retry even with policy", async () => {
  const { backend } = createMockBackend();
  const { delays, sleep } = recordingSleep();
  let fetchCalls = 0;
  const connector = retryableConnector(async () => {
    fetchCalls += 1;
    throw new IntegrationError("AUTHENTICATION_FAILED", "bad credentials");
  });

  const outcome = await runIntegrationSync({
    connector,
    backend,
    organizationId: ORG,
    integrationId: INT,
    providerKey: "retry-tms",
    config: {},
    credential: null,
    trigger: "SCHEDULED",
    cursor: null,
    retry: { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 100, sleep },
  });

  assert.equal(fetchCalls, 1);
  assert.equal(outcome.status, "FAILED");
  assert.equal(outcome.error.code, "AUTHENTICATION_FAILED");
  assert.deepEqual(delays, []);
});

// ---------- Truck / Driver materialization ----------

function makeFleetRepository(seed = {}) {
  const state = {
    externalRecords: new Map(),
    trucks: new Map(),
    drivers: new Map(),
    events: [],
    truckSeq: 0,
    driverSeq: 0,
    ...seed,
  };

  return {
    state,
    async findExternalRecord({ organizationId, providerKey, entityKind, externalId }) {
      const rec = state.externalRecords.get(
        `${organizationId}|${providerKey}|${entityKind}|${externalId}`,
      );
      return rec
        ? {
            id: rec.id,
            internalKind: rec.internalKind ?? null,
            internalId: rec.internalId ?? null,
            payload: rec.payload ?? null,
          }
        : null;
    },
    async findTruckById({ organizationId, id }) {
      const row = state.trucks.get(id);
      return row && row.organizationId === organizationId ? row : null;
    },
    async findTruckByUnitNumber({ organizationId, unitNumber }) {
      for (const row of state.trucks.values()) {
        if (row.organizationId === organizationId && row.unitNumber === unitNumber) {
          return { id: row.id };
        }
      }
      return null;
    },
    async findTruckByVin({ organizationId, vin }) {
      for (const row of state.trucks.values()) {
        if (row.organizationId === organizationId && row.vin === vin) {
          return { id: row.id };
        }
      }
      return null;
    },
    async createTruck({ organizationId, fields }) {
      const id = `truck-${++state.truckSeq}`;
      state.trucks.set(id, {
        id,
        organizationId,
        unitNumber: fields.unitNumber,
        vin: fields.vin ?? null,
        status: "AVAILABLE",
      });
      return { id };
    },
    async updateTruckFields({ organizationId, id, fields }) {
      const row = state.trucks.get(id);
      assert.equal(row.organizationId, organizationId);
      Object.assign(row, fields);
    },
    async findDriverById({ organizationId, id }) {
      const row = state.drivers.get(id);
      return row && row.organizationId === organizationId ? row : null;
    },
    async findDriverByLicenseNumber({ organizationId, licenseNumber }) {
      for (const row of state.drivers.values()) {
        if (
          row.organizationId === organizationId &&
          row.licenseNumber === licenseNumber
        ) {
          return { id: row.id };
        }
      }
      return null;
    },
    async createDriver({ organizationId, fields }) {
      const id = `driver-${++state.driverSeq}`;
      state.drivers.set(id, {
        id,
        organizationId,
        name: fields.name,
        phone: fields.phone ?? null,
        licenseNumber: fields.licenseNumber ?? null,
        status: "AVAILABLE",
      });
      return { id };
    },
    async updateDriverFields({ organizationId, id, fields }) {
      const row = state.drivers.get(id);
      assert.equal(row.organizationId, organizationId);
      Object.assign(row, fields);
    },
    async linkExternalRecord({ organizationId, recordId, internalKind, internalId }) {
      for (const r of state.externalRecords.values()) {
        if (r.id === recordId && r.organizationId === organizationId) {
          r.internalKind = internalKind;
          r.internalId = internalId;
        }
      }
    },
    async recordEvent(input) {
      state.events.push(input);
    },
  };
}

function seedFleetRecord(state, { entityKind, externalId, payload, internalId = null, providerKey = PROVIDER }) {
  const id = `rec-${entityKind}-${externalId}`;
  state.externalRecords.set(`${ORG}|${providerKey}|${entityKind}|${externalId}`, {
    id,
    organizationId: ORG,
    providerKey,
    entityKind,
    externalId,
    internalKind: internalId
      ? entityKind === "TRUCK"
        ? "Truck"
        : "Driver"
      : null,
    internalId,
    payload: JSON.stringify(payload),
    previousPayload: null,
  });
  return {
    providerKey,
    entityKind,
    externalId,
    recordId: id,
    previousPayload: null,
  };
}

function fleetCtx() {
  return { organizationId: ORG, integrationId: INT, providerKey: PROVIDER };
}

const truckPayload = { name: "T-101", vin: "1HGBH41JXMN109186" };
const driverPayload = {
  name: "Ada Driver",
  phone: "+15551234567",
  licenseNumber: "DL-99887",
};

test("truck: new external truck is created and linked", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  const ref = seedFleetRecord(state, {
    entityKind: "TRUCK",
    externalId: "veh-1",
    payload: truckPayload,
  });

  const outcome = await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [ref],
  });

  assert.deepEqual(outcome, { mapped: 1, updated: 0, unchanged: 0, failed: 0 });
  assert.equal(state.trucks.size, 1);
  const truck = [...state.trucks.values()][0];
  assert.equal(truck.unitNumber, "T-101");
  assert.equal(truck.vin, "1HGBH41JXMN109186");
  assert.equal(truck.status, "AVAILABLE");

  const rec = state.externalRecords.get(`${ORG}|${PROVIDER}|TRUCK|veh-1`);
  assert.equal(rec.internalKind, "Truck");
  assert.equal(rec.internalId, truck.id);
});

test("truck: existing truck matched by unit number is linked, not duplicated", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  state.trucks.set("truck-existing", {
    id: "truck-existing",
    organizationId: ORG,
    unitNumber: "T-101",
    vin: null,
    status: "ON_ROUTE",
  });
  const ref = seedFleetRecord(state, {
    entityKind: "TRUCK",
    externalId: "veh-1",
    payload: truckPayload,
  });

  const outcome = await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [ref],
  });

  assert.equal(outcome.failed, 0);
  assert.equal(state.trucks.size, 1);
  const truck = state.trucks.get("truck-existing");
  // VIN was empty → external fills it; status untouched.
  assert.equal(truck.vin, "1HGBH41JXMN109186");
  assert.equal(truck.status, "ON_ROUTE");
  const rec = state.externalRecords.get(`${ORG}|${PROVIDER}|TRUCK|veh-1`);
  assert.equal(rec.internalId, "truck-existing");
});

test("truck: re-sync of linked record is idempotent and manual edits win", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  const ref = seedFleetRecord(state, {
    entityKind: "TRUCK",
    externalId: "veh-1",
    payload: truckPayload,
  });
  await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [ref],
  });
  assert.equal(state.trucks.size, 1);
  const truck = [...state.trucks.values()][0];

  // Dispatcher manually corrects the VIN.
  truck.vin = "MANUAL-VIN-999";

  // Second sync: same payload re-materialized through the internal link.
  const second = await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [{ ...ref }],
  });
  assert.equal(second.failed, 0);
  assert.equal(state.trucks.size, 1);
  assert.equal(truck.vin, "MANUAL-VIN-999");
});

test("truck: changed external VIN refreshes while truck still holds external value", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  const ref = seedFleetRecord(state, {
    entityKind: "TRUCK",
    externalId: "veh-1",
    payload: truckPayload,
  });
  await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [ref],
  });
  const truck = [...state.trucks.values()][0];

  // Provider sends a corrected VIN; previous external payload had the old one.
  const newPayload = { name: "T-101", vin: "1HGBH41JXMN109187" };
  const rec = state.externalRecords.get(`${ORG}|${PROVIDER}|TRUCK|veh-1`);
  rec.payload = JSON.stringify(newPayload);

  const outcome = await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [{ ...ref, previousPayload: JSON.stringify(truckPayload) }],
  });
  assert.equal(outcome.failed, 0);
  assert.equal(truck.vin, "1HGBH41JXMN109187");
});

test("truck: missing unit number fails mapping without creating a truck", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  const ref = seedFleetRecord(state, {
    entityKind: "TRUCK",
    externalId: "veh-bad",
    payload: { vin: "1HGBH41JXMN109186" },
  });
  const outcome = await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [ref],
  });
  assert.equal(outcome.failed, 1);
  assert.equal(state.trucks.size, 0);
  assert.equal(
    state.events.filter((e) => e.kind === "EXTERNAL_RECORD_MAPPING_FAILED").length,
    1,
  );
});

test("driver: new external driver is created and linked", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  const ref = seedFleetRecord(state, {
    entityKind: "DRIVER",
    externalId: "drv-1",
    payload: driverPayload,
  });

  const outcome = await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [ref],
  });

  assert.deepEqual(outcome, { mapped: 1, updated: 0, unchanged: 0, failed: 0 });
  assert.equal(state.drivers.size, 1);
  const driver = [...state.drivers.values()][0];
  assert.equal(driver.name, "Ada Driver");
  assert.equal(driver.licenseNumber, "DL-99887");
  assert.equal(driver.status, "AVAILABLE");
  const rec = state.externalRecords.get(`${ORG}|${PROVIDER}|DRIVER|drv-1`);
  assert.equal(rec.internalKind, "Driver");
  assert.equal(rec.internalId, driver.id);
});

test("driver: existing driver matched by license number is linked", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  state.drivers.set("driver-existing", {
    id: "driver-existing",
    organizationId: ORG,
    name: "Manual Name",
    phone: null,
    licenseNumber: "DL-99887",
    status: "ON_DUTY",
  });
  const ref = seedFleetRecord(state, {
    entityKind: "DRIVER",
    externalId: "drv-1",
    payload: driverPayload,
  });

  const outcome = await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [ref],
  });

  assert.equal(outcome.failed, 0);
  assert.equal(state.drivers.size, 1);
  const driver = state.drivers.get("driver-existing");
  // Pre-existing name is treated as manual → preserved; phone was empty → filled.
  assert.equal(driver.name, "Manual Name");
  assert.equal(driver.phone, "+15551234567");
  assert.equal(driver.status, "ON_DUTY");
  const rec = state.externalRecords.get(`${ORG}|${PROVIDER}|DRIVER|drv-1`);
  assert.equal(rec.internalId, "driver-existing");
});

test("driver: re-sync preserves manual name edit", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  const ref = seedFleetRecord(state, {
    entityKind: "DRIVER",
    externalId: "drv-1",
    payload: driverPayload,
  });
  await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [ref],
  });
  const driver = [...state.drivers.values()][0];
  driver.name = "Preferred Name";

  const second = await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [{ ...ref }],
  });
  assert.equal(second.failed, 0);
  assert.equal(driver.name, "Preferred Name");
  assert.equal(state.drivers.size, 1);
});

test("driver: missing name fails mapping without creating a driver", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  const ref = seedFleetRecord(state, {
    entityKind: "DRIVER",
    externalId: "drv-bad",
    payload: { licenseNumber: "DL-1" },
  });
  const outcome = await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    ...fleetCtx(),
    refs: [ref],
  });
  assert.equal(outcome.failed, 1);
  assert.equal(state.drivers.size, 0);
});

test("driver: provider without license number still links idempotently", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  const payload = { name: "No License" };
  const ref = seedFleetRecord(state, {
    entityKind: "DRIVER",
    externalId: "drv-nolicense",
    payload,
    providerKey: "motive",
  });
  const first = await materializeExternalRecords({
    repository: repo,
    mapper: motiveFleetMapper,
    organizationId: ORG,
    integrationId: INT,
    providerKey: "motive",
    refs: [ref],
  });
  assert.equal(first.mapped, 1);
  assert.equal(state.drivers.size, 1);

  // Re-sync hits the internal link — no duplicate even without license match.
  const second = await materializeExternalRecords({
    repository: repo,
    mapper: motiveFleetMapper,
    organizationId: ORG,
    integrationId: INT,
    providerKey: "motive",
    refs: [{ ...ref }],
  });
  assert.equal(second.failed, 0);
  assert.equal(state.drivers.size, 1);
});

test("fleet: cross-tenant isolation for truck and driver materialization", async () => {
  const repo = makeFleetRepository();
  const { state } = repo;
  // Org A truck with same unit number.
  state.trucks.set("truck-A", {
    id: "truck-A",
    organizationId: ORG,
    unitNumber: "T-101",
    vin: null,
    status: "AVAILABLE",
  });
  state.externalRecords.set(`${ORG}|${PROVIDER}|TRUCK|veh-1`, {
    id: "rec-A",
    organizationId: ORG,
    providerKey: PROVIDER,
    entityKind: "TRUCK",
    externalId: "veh-1",
    internalKind: null,
    internalId: null,
    payload: JSON.stringify(truckPayload),
    previousPayload: null,
  });

  // Org B external record, same unit number → must create its own truck.
  state.externalRecords.set(`org-2|${PROVIDER}|TRUCK|veh-1`, {
    id: "rec-B",
    organizationId: "org-2",
    providerKey: PROVIDER,
    entityKind: "TRUCK",
    externalId: "veh-1",
    internalKind: null,
    internalId: null,
    payload: JSON.stringify(truckPayload),
    previousPayload: null,
  });

  const outcome = await materializeExternalRecords({
    repository: repo,
    mapper: samsaraFleetMapper,
    organizationId: "org-2",
    integrationId: "int-B",
    providerKey: PROVIDER,
    refs: [
      {
        providerKey: PROVIDER,
        entityKind: "TRUCK",
        externalId: "veh-1",
        recordId: "rec-B",
        previousPayload: null,
      },
    ],
  });

  assert.equal(outcome.mapped, 1);
  assert.equal(state.trucks.size, 2);
  const orgBTruck = [...state.trucks.values()].find(
    (t) => t.organizationId === "org-2",
  );
  assert.ok(orgBTruck);
  assert.notEqual(orgBTruck.id, "truck-A");
});
