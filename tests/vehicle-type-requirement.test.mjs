import assert from "node:assert/strict";
import test from "node:test";
import {
  parseLoadInput,
  parseLoadVehicleTypeInput,
} from "../src/fleet/operations-validation.ts";
import { createLoadWithDeliveries } from "../src/fleet/operations-service.ts";
import { analyzeDeliveryRisk } from "../src/fleet/delivery-risk.ts";
import {
  assessReassignmentCandidate,
  getReassignmentRecommendations,
} from "../src/fleet/reassignment-engine.ts";
import { LOAD_FIELD_OWNERSHIP } from "../src/integrations/materialize/policy.ts";
import {
  deriveExternalLoadReference,
  mcleodOperationalMapper,
} from "../src/integrations/materialize/mcleod.ts";
import { materializeExternalRecords } from "../src/integrations/materialize/materializer.ts";

// ---------- parseLoadInput: requiredVehicleType ----------

function loadForm(vehicleType) {
  const form = new FormData();
  form.set("reference", "load-1");
  form.set("customerName", "Northwind");
  form.set("pickupAddress", "1 Warehouse Road");
  form.append("stopRecipientName", "Recipient 1");
  form.append("stopReference", "stop-1");
  form.append("stopDestinationAddress", "10 Market Street");
  if (vehicleType !== undefined) {
    form.set("requiredVehicleType", vehicleType);
  }
  return form;
}

test("required vehicle type omitted stays null", () => {
  const parsed = parseLoadInput(loadForm());
  assert.equal("error" in parsed, false);
  assert.equal(parsed.input.requiredVehicleType, null);
});

test("blank required vehicle type clears to null", () => {
  const parsed = parseLoadInput(loadForm(""));
  assert.equal("error" in parsed, false);
  assert.equal(parsed.input.requiredVehicleType, null);
});

test("valid required vehicle type is accepted", () => {
  for (const type of ["TRACTOR", "BOX_TRUCK", "STRAIGHT_TRUCK", "VAN", "PICKUP", "OTHER"]) {
    const parsed = parseLoadInput(loadForm(type));
    assert.equal("error" in parsed, false, `expected acceptance for ${type}`);
    assert.equal(parsed.input.requiredVehicleType, type);
  }
});

test("UNKNOWN is rejected as a dispatcher requirement", () => {
  const parsed = parseLoadInput(loadForm("UNKNOWN"));
  assert.equal("error" in parsed, true);
});

test("invalid and arbitrary required vehicle types are rejected", () => {
  for (const bad of ["semi truck", "box_truck", "BOX-TRUCK", "REEFER", "123"]) {
    const parsed = parseLoadInput(loadForm(bad));
    assert.equal("error" in parsed, true, `expected rejection for ${bad}`);
  }
});

// ---------- parseLoadVehicleTypeInput (edit path) ----------

test("vehicle type edit: valid value accepted, blank clears, invalid rejected", () => {
  const valid = new FormData();
  valid.set("requiredVehicleType", "VAN");
  assert.deepEqual(parseLoadVehicleTypeInput(valid), { input: "VAN" });

  const blank = new FormData();
  blank.set("requiredVehicleType", "");
  assert.deepEqual(parseLoadVehicleTypeInput(blank), { input: null });

  const missing = new FormData();
  assert.deepEqual(parseLoadVehicleTypeInput(missing), { input: null });

  for (const bad of ["UNKNOWN", "freight", "van"]) {
    const form = new FormData();
    form.set("requiredVehicleType", bad);
    const parsed = parseLoadVehicleTypeInput(form);
    assert.equal("error" in parsed, true, `expected rejection for ${bad}`);
  }
});

// ---------- persistence through createLoadWithDeliveries ----------

test("requiredVehicleType flows from load input into load creation", async () => {
  const parsed = parseLoadInput(loadForm("BOX_TRUCK"));
  assert.equal("error" in parsed, false);

  const created = [];
  await createLoadWithDeliveries(parsed.input, {
    async createLoad(input) {
      created.push(input);
      return { id: "load-1" };
    },
    async createDelivery() {
      return { id: "delivery-1" };
    },
    async createInitialStatusEvent() {},
  });

  assert.equal(created.length, 1);
  assert.equal(created[0].requiredVehicleType, "BOX_TRUCK");
});

// ---------- analyzeDeliveryRisk: vehicle-type fit ----------

function makeRiskInput(overrides = {}) {
  const delivery = {
    id: "delivery-1",
    organizationId: "org-a",
    loadId: "load-1",
    status: "IN_TRANSIT",
    riskLevel: "LOW",
    eta: new Date("2026-11-13T00:00:00.000Z"),
    weightKg: 5000,
    requiredVehicleType: null,
    ...overrides.delivery,
  };
  const truck = {
    id: "truck-1",
    organizationId: "org-a",
    unitNumber: "TR-1",
    status: "ON_ROUTE",
    deactivatedAt: null,
    capacityKg: 10000,
    vehicleType: "BOX_TRUCK",
    ...overrides.truck,
  };
  const driver = {
    id: "driver-1",
    organizationId: "org-a",
    name: "Driver One",
    status: "AVAILABLE",
    ...overrides.driver,
  };
  const currentAssignment =
    overrides.currentAssignment === undefined
      ? {
          id: "assignment-1",
          deliveryId: delivery.id,
          truckId: truck.id,
          driverId: driver.id,
          truck,
          driver,
        }
      : overrides.currentAssignment;
  const replacementTruck = {
    id: "truck-2",
    organizationId: "org-a",
    unitNumber: "TR-2",
    status: "AVAILABLE",
    deactivatedAt: null,
    capacityKg: 12000,
    vehicleType: "BOX_TRUCK",
    ...overrides.replacementTruck,
  };
  const replacementDriver = {
    id: "driver-2",
    organizationId: "org-a",
    name: "Driver Two",
    status: "AVAILABLE",
    ...overrides.replacementDriver,
  };
  const activeAssignments = currentAssignment
    ? [
        {
          id: currentAssignment.id,
          deliveryId: currentAssignment.deliveryId,
          loadId: delivery.loadId,
          truckId: currentAssignment.truckId,
          driverId: currentAssignment.driverId,
          endedAt: null,
        },
      ]
    : [];

  return {
    organizationId: "org-a",
    analyzedAt: new Date("2026-11-12T12:00:00.000Z"),
    delivery,
    currentAssignment,
    assignmentHistory: [],
    trucks: [truck, replacementTruck],
    drivers: [driver, replacementDriver],
    activeAssignments,
    events: [],
    ...overrides.input,
  };
}

test("no required vehicle type produces no vehicle-type risk signal", () => {
  const result = analyzeDeliveryRisk(makeRiskInput());
  assert.equal(result.status, "ASSESSED");
  assert.equal(result.riskLevel, "LOW");
  assert.ok(
    !result.evidence.some((item) => item.includes("vehicle type")),
    "no vehicle-type evidence expected without a requirement",
  );
  assert.ok(
    !result.reasons.some((reason) => reason.includes("vehicle type")),
  );
});

test("matching required and assigned vehicle type stays clear", () => {
  const result = analyzeDeliveryRisk(
    makeRiskInput({
      delivery: { requiredVehicleType: "BOX_TRUCK" },
      truck: { vehicleType: "BOX_TRUCK" },
    }),
  );
  assert.equal(result.status, "ASSESSED");
  assert.equal(result.riskLevel, "LOW");
  assert.ok(
    result.evidence.some((item) =>
      item.includes("matches the required type (BOX_TRUCK)"),
    ),
  );
});

test("mismatched required and assigned vehicle type is HIGH risk", () => {
  const result = analyzeDeliveryRisk(
    makeRiskInput({
      delivery: { requiredVehicleType: "TRACTOR" },
      truck: { vehicleType: "BOX_TRUCK" },
    }),
  );
  assert.equal(result.status, "ASSESSED");
  assert.equal(result.riskLevel, "HIGH");
  assert.ok(
    result.reasons.some((reason) =>
      reason.includes("does not match the required vehicle type (TRACTOR)"),
    ),
  );
  assert.ok(
    result.evidence.some((item) =>
      item.includes("Assigned truck vehicle type: BOX_TRUCK"),
    ),
  );
});

test("required type with UNKNOWN assigned type is insufficient data, never assumed fit", () => {
  const result = analyzeDeliveryRisk(
    makeRiskInput({
      delivery: { requiredVehicleType: "BOX_TRUCK" },
      truck: { vehicleType: "UNKNOWN" },
    }),
  );
  assert.equal(result.status, "INSUFFICIENT_DATA");
  assert.equal(result.riskLevel, null);
  assert.ok(
    result.limitations.some((limitation) =>
      limitation.includes("vehicle-type fit cannot be verified"),
    ),
  );
});

test("required type without an assigned truck keeps existing unassigned behavior", () => {
  const result = analyzeDeliveryRisk(
    makeRiskInput({
      delivery: { requiredVehicleType: "BOX_TRUCK", status: "ASSIGNED" },
      currentAssignment: null,
    }),
  );
  assert.equal(result.riskLevel, "HIGH");
  assert.ok(
    result.reasons.some((reason) =>
      reason.includes("no current truck and driver assignment"),
    ),
  );
  assert.ok(
    !result.reasons.some((reason) => reason.includes("vehicle type")),
    "vehicle-type fit is only evaluated with an assigned truck",
  );
});

// ---------- assessReassignmentCandidate: vehicle-type fit ----------

function candidateInput({ requiredVehicleType = null, truckVehicleType = "BOX_TRUCK" } = {}) {
  return {
    organizationId: "org-a",
    delivery: {
      id: "delivery-1",
      organizationId: "org-a",
      loadId: "load-1",
      weightKg: 5000,
      requiredVehicleType,
    },
    currentAssignment: { id: "a-current", truckId: "truck-current", driverId: "driver-current" },
    truck: {
      id: "truck-new",
      organizationId: "org-a",
      unitNumber: "TR-9",
      status: "AVAILABLE",
      deactivatedAt: null,
      capacityKg: 10000,
      vehicleType: truckVehicleType,
    },
    driver: {
      id: "driver-new",
      organizationId: "org-a",
      name: "New Driver",
      status: "AVAILABLE",
    },
    activeAssignments: [],
  };
}

test("reassignment candidate with matching vehicle type is eligible", () => {
  const input = candidateInput({ requiredVehicleType: "BOX_TRUCK", truckVehicleType: "BOX_TRUCK" });
  const assessment = assessReassignmentCandidate(
    input.organizationId,
    input.delivery,
    input.currentAssignment,
    input.truck,
    input.driver,
    input.activeAssignments,
  );
  assert.equal(assessment.status, "ELIGIBLE");
});

test("reassignment candidate with mismatched vehicle type is ineligible", () => {
  const input = candidateInput({ requiredVehicleType: "TRACTOR", truckVehicleType: "VAN" });
  const assessment = assessReassignmentCandidate(
    input.organizationId,
    input.delivery,
    input.currentAssignment,
    input.truck,
    input.driver,
    input.activeAssignments,
  );
  assert.equal(assessment.status, "INELIGIBLE");
  assert.match(assessment.reason, /does not match the required vehicle type/);
});

test("reassignment candidate with UNKNOWN type and a requirement is insufficient data", () => {
  for (const truckVehicleType of ["UNKNOWN", null]) {
    const input = candidateInput({ requiredVehicleType: "BOX_TRUCK", truckVehicleType });
    const assessment = assessReassignmentCandidate(
      input.organizationId,
      input.delivery,
      input.currentAssignment,
      input.truck,
      input.driver,
      input.activeAssignments,
    );
    assert.equal(assessment.status, "INSUFFICIENT_DATA", `type=${truckVehicleType}`);
    assert.match(assessment.reason, /vehicle type is unknown/);
  }
});

test("reassignment recommendations filter mismatched trucks when a requirement exists", () => {
  const base = makeRiskInput({
    delivery: { requiredVehicleType: "TRACTOR", status: "ASSIGNED" },
    truck: { vehicleType: "TRACTOR" },
    replacementTruck: { vehicleType: "BOX_TRUCK" },
  });
  // Current truck is a TRACTOR matching the requirement; the BOX_TRUCK
  // replacement must not be recommended.
  const result = getReassignmentRecommendations({
    organizationId: "org-a",
    delivery: {
      id: base.delivery.id,
      organizationId: base.delivery.organizationId,
      loadId: base.delivery.loadId,
      weightKg: base.delivery.weightKg,
      requiredVehicleType: base.delivery.requiredVehicleType,
    },
    currentAssignment: {
      id: base.currentAssignment.id,
      truckId: base.currentAssignment.truckId,
      driverId: base.currentAssignment.driverId,
    },
    trucks: base.trucks,
    drivers: base.drivers,
    activeAssignments: base.activeAssignments,
  });
  assert.equal(result.eligibleCount, 0);
  assert.equal(result.recommended, null);
});

// ---------- provider sync safety ----------

test("requiredVehicleType is declared TRUXERA_OWNED and never mapped from providers", () => {
  assert.equal(LOAD_FIELD_OWNERSHIP.requiredVehicleType, "TRUXERA_OWNED");

  const mapped = mcleodOperationalMapper.mapLoad({
    orderId: "ORD-1",
    billToCustomerCode: "CUST-1",
    pickup: { location: "Dallas, TX" },
  });
  assert.ok(mapped);
  assert.equal("requiredVehicleType" in mapped, false);
});

// ---------- materialization cannot overwrite a dispatcher-set requirement ----------

const ORG = "org-1";
const INT = "int-1";
const PROVIDER = "mcleod-track-and-trace";

function makeSyncRepository() {
  const state = {
    externalRecords: new Map(),
    loads: new Map(),
    deliveries: new Map(),
    events: [],
    loadSeq: 0,
    deliverySeq: 0,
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
    async findLoadById({ organizationId, id }) {
      const row = state.loads.get(id);
      return row && row.organizationId === organizationId ? row : null;
    },
    async findLoadByReference({ organizationId, reference }) {
      for (const row of state.loads.values()) {
        if (row.organizationId === organizationId && row.reference === reference) {
          return { id: row.id };
        }
      }
      return null;
    },
    async createLoad({ organizationId, fields }) {
      const id = `load-${++state.loadSeq}`;
      state.loads.set(id, { id, organizationId, ...fields });
      return { id };
    },
    async updateLoadFields({ organizationId, id, fields }) {
      const row = state.loads.get(id);
      assert.equal(row.organizationId, organizationId);
      Object.assign(row, fields);
    },
    async findDeliveryById({ organizationId, id }) {
      const row = state.deliveries.get(id);
      return row && row.organizationId === organizationId ? row : null;
    },
    async createDelivery({ organizationId, loadId, stopNumber, fields }) {
      const id = `del-${++state.deliverySeq}`;
      state.deliveries.set(id, {
        id,
        organizationId,
        loadId,
        stopNumber,
        reference: null,
        recipientName: null,
        status: "PLANNED",
        riskLevel: "LOW",
        deliveredAt: null,
        ...fields,
      });
      return { id };
    },
    async updateDeliveryFields({ organizationId, id, fields }) {
      const row = state.deliveries.get(id);
      assert.equal(row.organizationId, organizationId);
      Object.assign(row, fields);
    },
    async maxDeliveryStopNumber({ organizationId, loadId }) {
      let max = 0;
      for (const row of state.deliveries.values()) {
        if (row.organizationId === organizationId && row.loadId === loadId) {
          max = Math.max(max, row.stopNumber);
        }
      }
      return max;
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

function loadPayload(overrides = {}) {
  return {
    orderId: "ORD-1001",
    billToCustomerCode: "CUST-77",
    pickup: {
      location: "Dallas, TX 75201",
      scheduledArrivalEarly: "2026-01-10T08:00:00Z",
      scheduledArrivalLate: "2026-01-10T10:00:00Z",
    },
    ...overrides,
  };
}

function seedLoadRecord(state, payload) {
  const externalId = payload.orderId;
  state.externalRecords.set(`${ORG}|${PROVIDER}|LOAD|${externalId}`, {
    id: `rec-LOAD-${externalId}`,
    organizationId: ORG,
    providerKey: PROVIDER,
    entityKind: "LOAD",
    externalId,
    internalKind: null,
    internalId: null,
    payload: JSON.stringify(payload),
    previousPayload: null,
  });
  return {
    providerKey: PROVIDER,
    entityKind: "LOAD",
    externalId,
    recordId: `rec-LOAD-${externalId}`,
    previousPayload: null,
  };
}

test("provider sync never creates or overwrites requiredVehicleType", async () => {
  const repo = makeSyncRepository();
  const { state } = repo;
  const firstPayload = loadPayload();

  await materializeExternalRecords({
    repository: repo,
    mapper: mcleodOperationalMapper,
    organizationId: ORG,
    integrationId: INT,
    providerKey: PROVIDER,
    refs: [seedLoadRecord(state, firstPayload)],
  });

  const load = [...state.loads.values()][0];
  assert.equal(load.requiredVehicleType, undefined);

  // Dispatcher sets the requirement after materialization.
  load.requiredVehicleType = "BOX_TRUCK";

  // A later provider sync with changed shared fields must preserve it.
  const secondPayload = loadPayload({
    pickup: {
      ...firstPayload.pickup,
      location: "Houston, TX 77001",
      scheduledArrivalEarly: "2026-01-12T08:00:00Z",
    },
  });
  for (const r of state.externalRecords.values()) {
    r.payload = JSON.stringify(secondPayload);
  }
  state.externalRecords.get(`${ORG}|${PROVIDER}|LOAD|ORD-1001`).previousPayload =
    JSON.stringify(firstPayload);

  await materializeExternalRecords({
    repository: repo,
    mapper: mcleodOperationalMapper,
    organizationId: ORG,
    integrationId: INT,
    providerKey: PROVIDER,
    refs: [
      {
        providerKey: PROVIDER,
        entityKind: "LOAD",
        externalId: "ORD-1001",
        recordId: `rec-LOAD-ORD-1001`,
        previousPayload: JSON.stringify(firstPayload),
      },
    ],
  });

  assert.equal(load.requiredVehicleType, "BOX_TRUCK");
  // Shared fields still refresh normally.
  assert.equal(load.pickupAddress, "Houston, TX 77001");
  assert.equal(load.reference, deriveExternalLoadReference(PROVIDER, "ORD-1001"));
});
