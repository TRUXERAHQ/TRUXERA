import assert from "node:assert/strict";
import test from "node:test";
import { materializeExternalRecords } from "../src/integrations/materialize/materializer.ts";
import {
  motiveFleetMapper,
  samsaraFleetMapper,
} from "../src/integrations/materialize/fleet.ts";
import { mapMotiveVehicle } from "../src/integrations/connectors/motive-normalize.ts";
import { normalizeTruckVehicleType } from "../src/trucks/truck-type.ts";

const ORG = "org-1";
const OTHER_ORG = "org-2";
const INT = "int-motive";
const PROVIDER = "motive";

function truckPayload(overrides = {}) {
  return {
    number: "TRK-104",
    vin: "1FUJGLDR8CLBP8834",
    make: "Freightliner",
    model: "Cascadia",
    year: 2020,
    licensePlate: "ABC123",
    vehicleType: "tractor",
    status: "active",
    currentDriverId: "drv-9",
    ...overrides,
  };
}

function driverPayload(overrides = {}) {
  return {
    name: "John Smith",
    phone: "555-0100",
    licenseNumber: "D1234567",
    ...overrides,
  };
}

function makeRepository() {
  const state = {
    externalRecords: new Map(),
    trucks: new Map(),
    drivers: new Map(),
    providerAssignments: new Map(),
    events: [],
    truckSeq: 0,
    driverSeq: 0,
  };

  const assignmentKey = (r) =>
    `${r.organizationId}|${r.integrationId}|${r.truckId}`;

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
            lastSyncedAt: rec.lastSyncedAt ?? null,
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
      state.trucks.set(id, { id, organizationId, ...fields });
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
      state.drivers.set(id, { id, organizationId, ...fields });
      return { id };
    },
    async updateDriverFields({ organizationId, id, fields }) {
      const row = state.drivers.get(id);
      assert.equal(row.organizationId, organizationId);
      Object.assign(row, fields);
    },
    async upsertProviderVehicleAssignment(input) {
      const key = assignmentKey(input);
      state.providerAssignments.set(key, { ...input });
    },
    async clearProviderVehicleAssignment({ organizationId, integrationId, truckId }) {
      state.providerAssignments.delete(
        `${organizationId}|${integrationId}|${truckId}`,
      );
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
    // Unused by TRUCK/DRIVER materialization; required by the interface.
    async findLoadById() { return null; },
    async findLoadByReference() { return null; },
    async createLoad() { return { id: "load-x" }; },
    async updateLoadFields() {},
    async findDeliveryById() { return null; },
    async createDelivery() { return { id: "del-x" }; },
    async updateDeliveryFields() {},
    async maxDeliveryStopNumber() { return 0; },
  };
}

function seed(state, { organizationId = ORG, providerKey = PROVIDER, entityKind, externalId, payload }) {
  const id = `rec-${entityKind}-${externalId}`;
  state.externalRecords.set(
    `${organizationId}|${providerKey}|${entityKind}|${externalId}`,
    {
      id,
      organizationId,
      providerKey,
      entityKind,
      externalId,
      internalKind: null,
      internalId: null,
      payload: JSON.stringify(payload),
      lastSyncedAt: new Date("2026-12-16T12:00:00Z"),
    },
  );
  return {
    providerKey,
    entityKind,
    externalId,
    recordId: id,
    previousPayload: null,
  };
}

async function syncFleet(repo, refs, overrides = {}) {
  return materializeExternalRecords({
    repository: repo,
    mapper: overrides.mapper ?? motiveFleetMapper,
    organizationId: overrides.organizationId ?? ORG,
    integrationId: overrides.integrationId ?? INT,
    providerKey: overrides.providerKey ?? PROVIDER,
    refs,
  });
}

// ---------- Truck vehicle type normalization ----------

test("truck vehicle type normalizes provider/manual values into the taxonomy", () => {
  assert.equal(normalizeTruckVehicleType("tractor"), "TRACTOR");
  assert.equal(normalizeTruckVehicleType("semi truck"), "TRACTOR");
  assert.equal(normalizeTruckVehicleType("day cab"), "TRACTOR");
  assert.equal(normalizeTruckVehicleType("box truck"), "BOX_TRUCK");
  assert.equal(normalizeTruckVehicleType("straight truck"), "STRAIGHT_TRUCK");
  assert.equal(normalizeTruckVehicleType("cargo van"), "VAN");
  assert.equal(normalizeTruckVehicleType("step van"), "VAN");
  assert.equal(normalizeTruckVehicleType("pickup"), "PICKUP");
  assert.equal(normalizeTruckVehicleType("flatbed"), "UNKNOWN");
  assert.equal(normalizeTruckVehicleType(""), null);
  assert.equal(normalizeTruckVehicleType(null), null);
  assert.equal(normalizeTruckVehicleType(42), null);
});

// ---------- Motive vehicle mapping: assignment + detail fields ----------

test("motive vehicle mapping preserves driver pairing and vehicle details", () => {
  const entity = mapMotiveVehicle({
    vehicle: {
      id: 6620,
      number: "TRK-104",
      vin: "1FUJGLDR8CLBP8834",
      make: "Freightliner",
      model: "Cascadia",
      year: "2020",
      status: "active",
      license_plate_number: "ABC123",
      current_driver: { id: 11, first_name: "John", last_name: "Smith", role: "driver" },
      permanent_driver: { id: 11 },
    },
  });
  assert.equal(entity.kind, "TRUCK");
  assert.equal(entity.externalId, "6620");
  assert.equal(entity.data.number, "TRK-104");
  assert.equal(entity.data.currentDriverId, "11");
  assert.equal(entity.data.permanentDriverId, "11");
  assert.equal(entity.data.make, "Freightliner");
  assert.equal(entity.data.year, "2020");
  assert.equal(entity.data.status, "active");
});

test("motive vehicle mapping keeps explicit unassigned and absent keys distinct", () => {
  const unassigned = mapMotiveVehicle({
    vehicle: { id: 1, number: "T-1", current_driver: null },
  });
  assert.ok("currentDriverId" in unassigned.data);
  assert.equal(unassigned.data.currentDriverId, null);

  const absent = mapMotiveVehicle({
    vehicle: { id: 2, number: "T-2" },
  });
  assert.ok(!("currentDriverId" in absent.data));
});

// ---------- Materialization: truck fields + provider assignment ----------

test("truck materializes provider vehicle details without fabricating missing fields", async () => {
  const repo = makeRepository();
  const { state } = repo;
  const ref = seed(state, {
    entityKind: "TRUCK",
    externalId: "veh-1",
    payload: {
      number: "TRK-104",
      vin: "1FUJGLDR8CLBP8834",
      currentDriverId: null,
    },
  });

  const outcome = await syncFleet(repo, [ref]);
  assert.equal(outcome.failed, 0);
  const truck = [...state.trucks.values()][0];
  assert.equal(truck.unitNumber, "TRK-104");
  assert.equal(truck.make, null);
  assert.equal(truck.model, null);
  assert.equal(truck.year, null);
  assert.equal(truck.licensePlate, null);
  assert.equal(truck.vehicleType, null);
  assert.equal(truck.providerStatus, null);
});

test("provider vehicle details materialize onto the truck", async () => {
  const repo = makeRepository();
  const { state } = repo;
  const ref = seed(state, {
    entityKind: "TRUCK",
    externalId: "veh-1",
    payload: truckPayload(),
  });
  await syncFleet(repo, [ref]);
  const truck = [...state.trucks.values()][0];
  assert.equal(truck.make, "Freightliner");
  assert.equal(truck.model, "Cascadia");
  assert.equal(truck.year, 2020);
  assert.equal(truck.licensePlate, "ABC123");
  assert.equal(truck.vehicleType, "TRACTOR");
  assert.equal(truck.providerStatus, "active");
});

test("driver assigned to vehicle creates a provider assignment", async () => {
  const repo = makeRepository();
  const { state } = repo;
  const truckRef = seed(state, { entityKind: "TRUCK", externalId: "veh-1", payload: truckPayload() });
  const driverRef = seed(state, { entityKind: "DRIVER", externalId: "drv-9", payload: driverPayload() });

  const outcome = await syncFleet(repo, [truckRef, driverRef]);
  assert.equal(outcome.failed, 0);
  assert.equal(state.providerAssignments.size, 1);

  const truck = [...state.trucks.values()][0];
  const driver = [...state.drivers.values()][0];
  const assignment = [...state.providerAssignments.values()][0];
  assert.equal(assignment.organizationId, ORG);
  assert.equal(assignment.integrationId, INT);
  assert.equal(assignment.providerKey, PROVIDER);
  assert.equal(assignment.truckId, truck.id);
  assert.equal(assignment.driverId, driver.id);
  assert.equal(assignment.externalVehicleId, "veh-1");
  assert.equal(assignment.externalDriverId, "drv-9");
});

test("vehicle reporting no driver creates no assignment", async () => {
  const repo = makeRepository();
  const { state } = repo;
  const truckRef = seed(state, {
    entityKind: "TRUCK",
    externalId: "veh-1",
    payload: truckPayload({ currentDriverId: null }),
  });
  const driverRef = seed(state, { entityKind: "DRIVER", externalId: "drv-9", payload: driverPayload() });
  await syncFleet(repo, [truckRef, driverRef]);
  assert.equal(state.providerAssignments.size, 0);
});

test("assignment change updates the same row (idempotent upsert)", async () => {
  const repo = makeRepository();
  const { state } = repo;
  const truckRef = seed(state, { entityKind: "TRUCK", externalId: "veh-1", payload: truckPayload() });
  const driverRef = seed(state, { entityKind: "DRIVER", externalId: "drv-9", payload: driverPayload() });
  const driver2Ref = seed(state, { entityKind: "DRIVER", externalId: "drv-10", payload: driverPayload({ name: "Jane Doe", licenseNumber: "D7654321" }) });
  await syncFleet(repo, [truckRef, driverRef, driver2Ref]);
  assert.equal(state.providerAssignments.size, 1);

  // Driver changes at the provider.
  const truckRec = state.externalRecords.get(`${ORG}|${PROVIDER}|TRUCK|veh-1`);
  truckRec.payload = JSON.stringify(truckPayload({ currentDriverId: "drv-10" }));
  await syncFleet(repo, [{ ...truckRef }]);

  assert.equal(state.providerAssignments.size, 1);
  const truck = [...state.trucks.values()][0];
  const jane = [...state.drivers.values()].find((d) => d.name === "Jane Doe");
  const assignment = state.providerAssignments.get(`${ORG}|${INT}|${truck.id}`);
  assert.equal(assignment.driverId, jane.id);
  assert.equal(assignment.externalDriverId, "drv-10");
});

test("assignment removal clears the provider pairing", async () => {
  const repo = makeRepository();
  const { state } = repo;
  const truckRef = seed(state, { entityKind: "TRUCK", externalId: "veh-1", payload: truckPayload() });
  const driverRef = seed(state, { entityKind: "DRIVER", externalId: "drv-9", payload: driverPayload() });
  await syncFleet(repo, [truckRef, driverRef]);
  assert.equal(state.providerAssignments.size, 1);

  const truckRec = state.externalRecords.get(`${ORG}|${PROVIDER}|TRUCK|veh-1`);
  truckRec.payload = JSON.stringify(truckPayload({ currentDriverId: null }));
  await syncFleet(repo, [{ ...truckRef }]);
  assert.equal(state.providerAssignments.size, 0);
});

test("absent currentDriverId key leaves existing assignment untouched", async () => {
  const repo = makeRepository();
  const { state } = repo;
  const truckRef = seed(state, { entityKind: "TRUCK", externalId: "veh-1", payload: truckPayload() });
  const driverRef = seed(state, { entityKind: "DRIVER", externalId: "drv-9", payload: driverPayload() });
  await syncFleet(repo, [truckRef, driverRef]);
  assert.equal(state.providerAssignments.size, 1);

  const truckRec = state.externalRecords.get(`${ORG}|${PROVIDER}|TRUCK|veh-1`);
  const rest = { ...truckPayload() };
  delete rest.currentDriverId;
  truckRec.payload = JSON.stringify(rest);
  await syncFleet(repo, [{ ...truckRef }]);
  assert.equal(state.providerAssignments.size, 1);
});

test("unresolved provider driver does not fabricate an assignment", async () => {
  const repo = makeRepository();
  const { state } = repo;
  const truckRef = seed(state, {
    entityKind: "TRUCK",
    externalId: "veh-1",
    payload: truckPayload({ currentDriverId: "drv-missing" }),
  });
  await syncFleet(repo, [truckRef]);
  assert.equal(state.providerAssignments.size, 0);
});

test("duplicate sync is idempotent", async () => {
  const repo = makeRepository();
  const { state } = repo;
  const refs = [
    seed(state, { entityKind: "TRUCK", externalId: "veh-1", payload: truckPayload() }),
    seed(state, { entityKind: "DRIVER", externalId: "drv-9", payload: driverPayload() }),
  ];
  await syncFleet(repo, refs);
  await syncFleet(repo, refs.map((r) => ({ ...r })));
  assert.equal(state.providerAssignments.size, 1);
  assert.equal(state.trucks.size, 1);
  assert.equal(state.drivers.size, 1);
});

test("organizations remain isolated for trucks, drivers, and assignments", async () => {
  const repo = makeRepository();
  const { state } = repo;

  // Org A materializes truck + driver + assignment.
  const aTruck = seed(state, { entityKind: "TRUCK", externalId: "veh-1", payload: truckPayload() });
  const aDriver = seed(state, { entityKind: "DRIVER", externalId: "drv-9", payload: driverPayload() });
  await syncFleet(repo, [aTruck, aDriver]);
  assert.equal(state.providerAssignments.size, 1);

  // Org B has identically-keyed external records — must not link org A rows.
  const bTruck = seed(state, {
    organizationId: OTHER_ORG,
    entityKind: "TRUCK",
    externalId: "veh-1",
    payload: truckPayload({ number: "TRK-999" }),
  });
  const bDriver = seed(state, {
    organizationId: OTHER_ORG,
    entityKind: "DRIVER",
    externalId: "drv-9",
    payload: driverPayload({ licenseNumber: "OTHER-1" }),
  });
  const outcome = await syncFleet(repo, [bTruck, bDriver], {
    organizationId: OTHER_ORG,
    integrationId: "int-B",
  });
  assert.equal(outcome.failed, 0);

  assert.equal(state.trucks.size, 2);
  assert.equal(state.drivers.size, 2);
  assert.equal(state.providerAssignments.size, 2);
  const orgBAssignment = [...state.providerAssignments.values()].find(
    (a) => a.organizationId === OTHER_ORG,
  );
  const orgATruck = [...state.trucks.values()].find((t) => t.organizationId === ORG);
  const orgBTruck = [...state.trucks.values()].find((t) => t.organizationId === OTHER_ORG);
  assert.notEqual(orgBAssignment.truckId, orgATruck.id);
  assert.equal(orgBAssignment.truckId, orgBTruck.id);
});

test("providers remain isolated for the same external ids", async () => {
  const repo = makeRepository();
  const { state } = repo;

  // Motive truck + driver materialize and create the provider assignment.
  await syncFleet(repo, [
    seed(state, { entityKind: "TRUCK", externalId: "veh-1", payload: truckPayload() }),
    seed(state, { entityKind: "DRIVER", externalId: "drv-9", payload: driverPayload() }),
  ]);
  assert.equal(state.providerAssignments.size, 1);

  // Samsara records with the same external ids carry no currentDriverId
  // key — they must not create or clear the Motive assignment.
  await syncFleet(
    repo,
    [
      seed(state, {
        providerKey: "samsara",
        entityKind: "TRUCK",
        externalId: "veh-1",
        payload: { name: "TRK-104", vin: "1FUJGLDR8CLBP8834" },
      }),
      seed(state, {
        providerKey: "samsara",
        entityKind: "DRIVER",
        externalId: "drv-9",
        payload: driverPayload({ licenseNumber: "S-1" }),
      }),
    ],
    { providerKey: "samsara", mapper: samsaraFleetMapper },
  );

  const assignments = [...state.providerAssignments.values()];
  assert.equal(assignments.length, 1);
  assert.equal(assignments[0].providerKey, "motive");
});
