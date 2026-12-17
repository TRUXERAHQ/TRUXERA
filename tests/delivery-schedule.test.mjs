import assert from "node:assert/strict";
import test from "node:test";
import { parseDeliveryScheduleInput } from "../src/fleet/operations-validation.ts";
import { updateDeliverySchedule } from "../src/fleet/operations-service.ts";
import { analyzeDeliveryRisk } from "../src/fleet/delivery-risk.ts";

function scheduleForm(fields = {}) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    form.set(name, value);
  }
  return form;
}

// ---------- parseDeliveryScheduleInput ----------

test("ETA only parses and leaves window fields null", () => {
  const parsed = parseDeliveryScheduleInput(
    scheduleForm({ eta: "2026-11-12T15:00" }),
  );
  assert.equal("error" in parsed, false);
  assert.ok(parsed.input.eta instanceof Date);
  assert.equal(parsed.input.deliveryWindowStart, null);
  assert.equal(parsed.input.deliveryWindowEnd, null);
});

test("window only parses and leaves ETA null", () => {
  const parsed = parseDeliveryScheduleInput(
    scheduleForm({
      deliveryWindowStart: "2026-11-12T14:00",
      deliveryWindowEnd: "2026-11-12T18:00",
    }),
  );
  assert.equal("error" in parsed, false);
  assert.equal(parsed.input.eta, null);
  assert.ok(parsed.input.deliveryWindowStart instanceof Date);
  assert.ok(parsed.input.deliveryWindowEnd instanceof Date);
});

test("ETA and window together parse as one schedule", () => {
  const parsed = parseDeliveryScheduleInput(
    scheduleForm({
      eta: "2026-11-12T16:30",
      deliveryWindowStart: "2026-11-12T14:00",
      deliveryWindowEnd: "2026-11-12T18:00",
    }),
  );
  assert.equal("error" in parsed, false);
  assert.equal(parsed.input.eta.getTime(), new Date("2026-11-12T16:30").getTime());
});

test("blank fields clear to null, matching Create Load semantics", () => {
  const parsed = parseDeliveryScheduleInput(
    scheduleForm({
      eta: "",
      deliveryWindowStart: "",
      deliveryWindowEnd: "",
    }),
  );
  assert.equal("error" in parsed, false);
  assert.deepEqual(parsed.input, {
    eta: null,
    deliveryWindowStart: null,
    deliveryWindowEnd: null,
  });
});

test("absent fields also clear to null", () => {
  const parsed = parseDeliveryScheduleInput(scheduleForm());
  assert.equal("error" in parsed, false);
  assert.deepEqual(parsed.input, {
    eta: null,
    deliveryWindowStart: null,
    deliveryWindowEnd: null,
  });
});

test("invalid datetime values are rejected", () => {
  const parsed = parseDeliveryScheduleInput(
    scheduleForm({ eta: "not-a-date" }),
  );
  assert.equal("error" in parsed, true);
});

test("window end before window start is rejected", () => {
  const parsed = parseDeliveryScheduleInput(
    scheduleForm({
      deliveryWindowStart: "2026-11-12T18:00",
      deliveryWindowEnd: "2026-11-12T14:00",
    }),
  );
  assert.equal("error" in parsed, true);
  assert.match(parsed.error, /window end/i);
});

test("window end equal to window start is accepted", () => {
  const parsed = parseDeliveryScheduleInput(
    scheduleForm({
      deliveryWindowStart: "2026-11-12T14:00",
      deliveryWindowEnd: "2026-11-12T14:00",
    }),
  );
  assert.equal("error" in parsed, false);
});

// ---------- updateDeliverySchedule (service + repository) ----------

function makeScheduleRepository(delivery) {
  const updates = [];
  return {
    updates,
    async findDelivery(id) {
      return delivery && delivery.id === id ? delivery : null;
    },
    async updateDeliverySchedule(id, input) {
      updates.push({ id, input });
      Object.assign(delivery, input);
    },
  };
}

const ORG = "org-a";
const DELIVERY_ID = "delivery-1";

test("schedule update persists ETA and window fields only", async () => {
  const delivery = {
    id: DELIVERY_ID,
    organizationId: ORG,
    loadId: "load-1",
    status: "IN_TRANSIT",
    riskLevel: "LOW",
    requiredDriveMinutes: 90,
  };
  const repository = makeScheduleRepository(delivery);
  const input = {
    eta: new Date("2026-11-12T16:00:00.000Z"),
    deliveryWindowStart: new Date("2026-11-12T14:00:00.000Z"),
    deliveryWindowEnd: new Date("2026-11-12T18:00:00.000Z"),
  };

  const result = await updateDeliverySchedule(
    ORG,
    DELIVERY_ID,
    input,
    repository,
  );

  assert.equal(result.ok, true);
  assert.equal(result.value.loadId, "load-1");
  assert.equal(repository.updates.length, 1);
  // Untouched fields are not part of the update payload contract.
  assert.deepEqual(Object.keys(repository.updates[0].input).sort(), [
    "deliveryWindowEnd",
    "deliveryWindowStart",
    "eta",
  ]);
  assert.equal(delivery.status, "IN_TRANSIT");
  assert.equal(delivery.riskLevel, "LOW");
  assert.equal(delivery.requiredDriveMinutes, 90);
});

test("schedule update rejects a missing delivery", async () => {
  const repository = makeScheduleRepository(null);
  const result = await updateDeliverySchedule(
    ORG,
    DELIVERY_ID,
    { eta: null, deliveryWindowStart: null, deliveryWindowEnd: null },
    repository,
  );
  assert.equal(result.ok, false);
  assert.match(result.error, /could not be found/);
  assert.equal(repository.updates.length, 0);
});

test("schedule update rejects a delivery in another organization", async () => {
  const repository = makeScheduleRepository({
    id: DELIVERY_ID,
    organizationId: "org-b",
    loadId: "load-9",
  });
  const result = await updateDeliverySchedule(
    ORG,
    DELIVERY_ID,
    { eta: new Date(), deliveryWindowStart: null, deliveryWindowEnd: null },
    repository,
  );
  assert.equal(result.ok, false);
  assert.match(result.error, /could not be found/);
  assert.equal(repository.updates.length, 0);
});

test("schedule update rejects window end before window start", async () => {
  const repository = makeScheduleRepository({
    id: DELIVERY_ID,
    organizationId: ORG,
    loadId: "load-1",
  });
  const result = await updateDeliverySchedule(
    ORG,
    DELIVERY_ID,
    {
      eta: null,
      deliveryWindowStart: new Date("2026-11-12T18:00:00.000Z"),
      deliveryWindowEnd: new Date("2026-11-12T14:00:00.000Z"),
    },
    repository,
  );
  assert.equal(result.ok, false);
  assert.match(result.error, /window end/i);
  assert.equal(repository.updates.length, 0);
});

// ---------- risk analysis consumes the updated schedule ----------

function riskInput(delivery) {
  const truck = {
    id: "truck-1",
    organizationId: ORG,
    unitNumber: "TR-1",
    status: "ON_ROUTE",
    deactivatedAt: null,
    capacityKg: 10000,
    vehicleType: null,
  };
  const driver = {
    id: "driver-1",
    organizationId: ORG,
    name: "Driver One",
    status: "AVAILABLE",
  };
  return {
    organizationId: ORG,
    analyzedAt: new Date("2026-11-12T12:00:00.000Z"),
    delivery: {
      id: delivery.id,
      organizationId: ORG,
      loadId: delivery.loadId,
      status: delivery.status,
      riskLevel: "LOW",
      eta: delivery.eta,
      deliveryWindowStart: delivery.deliveryWindowStart,
      deliveryWindowEnd: delivery.deliveryWindowEnd,
      weightKg: 5000,
      requiredVehicleType: null,
    },
    currentAssignment: {
      id: "assignment-1",
      deliveryId: delivery.id,
      truckId: truck.id,
      driverId: driver.id,
      truck,
      driver,
    },
    assignmentHistory: [],
    trucks: [truck],
    drivers: [driver],
    activeAssignments: [
      {
        id: "assignment-1",
        deliveryId: delivery.id,
        loadId: delivery.loadId,
        truckId: truck.id,
        driverId: driver.id,
        endedAt: null,
      },
    ],
    events: [],
  };
}

test("risk analysis reflects an updated ETA pushed beyond the window", () => {
  const delivery = {
    id: DELIVERY_ID,
    loadId: "load-1",
    status: "IN_TRANSIT",
    eta: new Date("2026-11-12T15:00:00.000Z"),
    deliveryWindowStart: null,
    deliveryWindowEnd: new Date("2026-11-12T18:00:00.000Z"),
  };

  const before = analyzeDeliveryRisk(riskInput(delivery));
  assert.equal(before.riskLevel, "LOW");

  // Simulate the persisted schedule update: ETA moves past the window end.
  delivery.eta = new Date("2026-11-12T21:00:00.000Z");

  const after = analyzeDeliveryRisk(riskInput(delivery));
  assert.equal(after.riskLevel, "HIGH");
  assert.ok(
    after.reasons.some((reason) =>
      reason.includes("exceeds the delivery window end"),
    ),
  );
});

test("risk analysis reflects a cleared window and ETA", () => {
  const delivery = {
    id: DELIVERY_ID,
    loadId: "load-1",
    status: "IN_TRANSIT",
    eta: new Date("2026-11-12T21:00:00.000Z"),
    deliveryWindowStart: null,
    deliveryWindowEnd: new Date("2026-11-12T18:00:00.000Z"),
  };

  const before = analyzeDeliveryRisk(riskInput(delivery));
  assert.equal(before.riskLevel, "HIGH");

  // Clearing all schedule fields returns the delivery to LOW.
  delivery.eta = null;
  delivery.deliveryWindowEnd = null;

  const after = analyzeDeliveryRisk(riskInput(delivery));
  assert.equal(after.riskLevel, "LOW");
});
