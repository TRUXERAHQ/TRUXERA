import assert from "node:assert/strict";
import test from "node:test";
import {
  EXTENDED_STOP_THRESHOLD_MINUTES,
  evaluateExtendedStop,
  vehicleLocationSpeedMps,
} from "../src/fleet/vehicle-motion.ts";
import { analyzeDeliveryRisk } from "../src/fleet/delivery-risk.ts";

const NOW = new Date("2026-11-12T12:00:00.000Z");

function iso(minutesAgo) {
  return new Date(NOW.getTime() - minutesAgo * 60000).toISOString();
}

function samsaraLocation(speedMph, minutesAgo = 5) {
  return {
    value: { speedMilesPerHour: speedMph, latitude: 41.1, longitude: -87.6 },
    sourceTimestamp: iso(minutesAgo),
  };
}

function motiveLocation(speedKph, minutesAgo = 5) {
  return {
    value: { speedKph, lat: 41.1, lon: -87.6 },
    sourceTimestamp: iso(minutesAgo),
  };
}

function motionRead({ provider = "samsara", location, samples = [] }) {
  return {
    truckId: "truck-1",
    location: location
      ? {
          value: location.value,
          sourceTimestamp: location.sourceTimestamp,
          stale: false,
          conflict: false,
          providerKey: provider,
        }
      : null,
    locationSamples: samples,
  };
}

function delivery(overrides = {}) {
  return {
    status: "IN_TRANSIT",
    eta: null,
    deliveryWindowEnd: null,
    ...overrides,
  };
}

// ---------- vehicleLocationSpeedMps ----------

test("Samsara mph and Motive kph both normalize to m/s", () => {
  assert.ok(
    Math.abs(vehicleLocationSpeedMps({ speedMilesPerHour: 10 }) - 4.4704) <
      0.001,
  );
  assert.ok(
    Math.abs(vehicleLocationSpeedMps({ speedKph: 36 }) - 10) < 0.001,
  );
  assert.equal(vehicleLocationSpeedMps({}), null);
  assert.equal(vehicleLocationSpeedMps(null), null);
});

// ---------- evaluateExtendedStop ----------

test("extended stop is not assessed before pickup", () => {
  const result = evaluateExtendedStop({
    delivery: delivery({ status: "ASSIGNED" }),
    motion: motionRead({ location: samsaraLocation(0) }),
    now: NOW,
  });
  assert.equal(result.state, "NOT_ASSESSED");
  assert.equal(result.reason, "NOT_APPLICABLE_STATUS");
});

test("extended stop reports NO_TELEMATICS without a motion read", () => {
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: null,
    now: NOW,
  });
  assert.equal(result.state, "NOT_ASSESSED");
  assert.equal(result.reason, "NO_TELEMATICS");
});

test("extended stop reports NO_LOCATION_DATA without a location view", () => {
  const read = motionRead({});
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: read,
    now: NOW,
  });
  assert.equal(result.state, "NOT_ASSESSED");
  assert.equal(result.reason, "NO_LOCATION_DATA");
});

test("extended stop reports STALE_DATA for a stale location", () => {
  const read = motionRead({ location: samsaraLocation(0) });
  read.location.stale = true;
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: read,
    now: NOW,
  });
  assert.equal(result.state, "NOT_ASSESSED");
  assert.equal(result.reason, "STALE_DATA");
});

test("extended stop reports CONFLICTING_DATA when providers disagree", () => {
  const read = motionRead({ location: samsaraLocation(0) });
  read.location.conflict = true;
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: read,
    now: NOW,
  });
  assert.equal(result.state, "NOT_ASSESSED");
  assert.equal(result.reason, "CONFLICTING_DATA");
});

test("extended stop reports INSUFFICIENT_LOCATION_DETAIL without speed", () => {
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: motionRead({
      location: { value: { latitude: 41.1 }, sourceTimestamp: iso(5) },
    }),
    now: NOW,
  });
  assert.equal(result.state, "NOT_ASSESSED");
  assert.equal(result.reason, "INSUFFICIENT_LOCATION_DETAIL");
});

test("a moving vehicle is MOVING, never flagged", () => {
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: motionRead({
      location: samsaraLocation(55, 5),
      samples: [samsaraLocation(0, 35), samsaraLocation(55, 5)],
    }),
    now: NOW,
  });
  assert.equal(result.state, "MOVING");
});

test("stationary below the threshold is WITHIN_EXPECTATION", () => {
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: motionRead({
      location: samsaraLocation(0, 5),
      samples: [samsaraLocation(0, 30), samsaraLocation(0, 5)],
    }),
    now: NOW,
  });
  assert.equal(result.state, "WITHIN_EXPECTATION");
  assert.equal(result.stationaryMinutes, 30);
  assert.equal(result.stationarySampleCount, 2);
});

test("stationary at the threshold is EXTENDED", () => {
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: motionRead({
      location: samsaraLocation(0, 5),
      samples: [
        samsaraLocation(0, EXTENDED_STOP_THRESHOLD_MINUTES + 5),
        samsaraLocation(0, 35),
        samsaraLocation(0, 5),
      ],
    }),
    now: NOW,
  });
  assert.equal(result.state, "EXTENDED");
  assert.equal(result.stationaryMinutes, EXTENDED_STOP_THRESHOLD_MINUTES + 5);
});

test("a moving sample breaks the stationary run", () => {
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: motionRead({
      location: samsaraLocation(0, 5),
      samples: [
        samsaraLocation(0, 120),
        samsaraLocation(60, 90),
        samsaraLocation(0, 35),
        samsaraLocation(0, 5),
      ],
    }),
    now: NOW,
  });
  // Only the contiguous stationary tail (35 -> 5 min) counts.
  assert.equal(result.state, "WITHIN_EXPECTATION");
  assert.equal(result.stationaryMinutes, 35);
});

test("a sample gap beyond tolerance ends the stationary run", () => {
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: motionRead({
      location: samsaraLocation(0, 5),
      samples: [
        samsaraLocation(0, 300),
        samsaraLocation(0, 200),
        samsaraLocation(0, 35),
        samsaraLocation(0, 5),
      ],
    }),
    now: NOW,
  });
  // 200 -> 35 min gap exceeds the 45-minute tolerance.
  assert.equal(result.state, "WITHIN_EXPECTATION");
  assert.equal(result.stationaryMinutes, 35);
});

test("Motive kph samples produce the same extended-stop result", () => {
  const result = evaluateExtendedStop({
    delivery: delivery(),
    motion: motionRead({
      provider: "motive",
      location: motiveLocation(0, 10),
      samples: [
        motiveLocation(0, 70),
        motiveLocation(0, 40),
        motiveLocation(0, 10),
      ],
    }),
    now: NOW,
  });
  assert.equal(result.state, "EXTENDED");
  assert.equal(result.providerKey, "motive");
});

// ---------- analyzeDeliveryRisk: ETA vs delivery window ----------

function riskInput(overrides = {}) {
  const deliveryRow = {
    id: "delivery-1",
    organizationId: "org-a",
    loadId: "load-1",
    status: "IN_TRANSIT",
    riskLevel: "LOW",
    eta: new Date("2026-11-12T15:00:00.000Z"),
    deliveryWindowStart: null,
    deliveryWindowEnd: new Date("2026-11-12T18:00:00.000Z"),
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
    vehicleType: null,
    ...overrides.truck,
  };
  const driver = {
    id: "driver-1",
    organizationId: "org-a",
    name: "Driver One",
    status: "AVAILABLE",
    ...overrides.driver,
  };
  return {
    organizationId: "org-a",
    analyzedAt: NOW,
    delivery: deliveryRow,
    currentAssignment: {
      id: "assignment-1",
      deliveryId: deliveryRow.id,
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
        deliveryId: deliveryRow.id,
        loadId: deliveryRow.loadId,
        truckId: truck.id,
        driverId: driver.id,
        endedAt: null,
      },
    ],
    events: [],
    ...overrides.input,
  };
}

test("ETA well inside the window stays LOW with buffer evidence", () => {
  const result = analyzeDeliveryRisk(riskInput());
  assert.equal(result.status, "ASSESSED");
  assert.equal(result.riskLevel, "LOW");
  assert.ok(
    result.evidence.some((item) => item.includes("min before the delivery window end")),
  );
});

test("ETA beyond the window end by a small margin is MEDIUM", () => {
  const result = analyzeDeliveryRisk(
    riskInput({
      delivery: { eta: new Date("2026-11-12T18:22:00.000Z") },
    }),
  );
  assert.equal(result.riskLevel, "MEDIUM");
  assert.ok(
    result.reasons.some((reason) => reason.includes("delivery window end")),
  );
  assert.equal(result.intervention.action, "Review ETA and delivery window");
});

test("ETA far beyond the window end is HIGH", () => {
  const result = analyzeDeliveryRisk(
    riskInput({
      delivery: { eta: new Date("2026-11-12T21:00:00.000Z") },
    }),
  );
  assert.equal(result.riskLevel, "HIGH");
  assert.ok(
    result.reasons.some((reason) => reason.includes("exceeds the delivery window end")),
  );
});

test("thin window buffer is MEDIUM even when ETA is inside the window", () => {
  const result = analyzeDeliveryRisk(
    riskInput({
      delivery: {
        eta: new Date("2026-11-12T17:45:00.000Z"),
        deliveryWindowEnd: new Date("2026-11-12T18:00:00.000Z"),
      },
    }),
  );
  assert.equal(result.riskLevel, "MEDIUM");
  assert.ok(
    result.reasons.some((reason) => reason.includes("buffer remains")),
  );
});

test("missing window fields skip the ETA/window assessment entirely", () => {
  const result = analyzeDeliveryRisk(
    riskInput({
      delivery: {
        deliveryWindowStart: undefined,
        deliveryWindowEnd: undefined,
      },
    }),
  );
  assert.equal(result.riskLevel, "LOW");
  assert.ok(!result.evidence.some((item) => item.includes("Delivery window")));
});

test("no ETA with a passed window end is MEDIUM", () => {
  const result = analyzeDeliveryRisk(
    riskInput({
      delivery: {
        eta: null,
        deliveryWindowEnd: new Date("2026-11-12T11:00:00.000Z"),
      },
    }),
  );
  assert.equal(result.riskLevel, "MEDIUM");
  assert.ok(result.limitations.some((item) => item.includes("No stored ETA")));
});

test("an extended stop during an active delivery is MEDIUM", () => {
  const result = analyzeDeliveryRisk(
    riskInput({
      input: {
        vehicleMotion: motionRead({
          location: samsaraLocation(0, 10),
          samples: [
            samsaraLocation(0, 70),
            samsaraLocation(0, 40),
            samsaraLocation(0, 10),
          ],
        }),
      },
    }),
  );
  assert.equal(result.riskLevel, "MEDIUM");
  assert.ok(
    result.reasons.some((reason) => reason.includes("remained stopped")),
  );
});

test("an extended stop beyond the window end is HIGH", () => {
  const result = analyzeDeliveryRisk(
    riskInput({
      delivery: { deliveryWindowEnd: new Date("2026-11-12T11:00:00.000Z") },
      input: {
        vehicleMotion: motionRead({
          location: samsaraLocation(0, 10),
          samples: [
            samsaraLocation(0, 70),
            samsaraLocation(0, 40),
            samsaraLocation(0, 10),
          ],
        }),
      },
    }),
  );
  assert.equal(result.riskLevel, "HIGH");
});

test("vehicle motion not supplied skips extended-stop assessment silently", () => {
  const result = analyzeDeliveryRisk(riskInput());
  assert.ok(
    !result.limitations.some((item) => item.includes("extended-stop")),
  );
});

test("vehicle motion with no signal data adds an honest limitation", () => {
  const result = analyzeDeliveryRisk(
    riskInput({ input: { vehicleMotion: null } }),
  );
  assert.ok(
    result.limitations.some((item) => item.includes("extended-stop risk is not assessed")),
  );
});

// ---------- intervention.action signal priority ----------

test("assignment-driven HIGH keeps assignment action when a schedule signal is also present", () => {
  const result = analyzeDeliveryRisk(
    riskInput({
      delivery: {
        weightKg: 15000,
        deliveryWindowEnd: new Date("2026-11-12T14:00:00.000Z"),
      },
    }),
  );
  assert.equal(result.riskLevel, "HIGH");
  assert.ok(
    result.reasons.some((reason) => reason.includes("capacity is insufficient")),
  );
  assert.ok(
    result.reasons.some((reason) => reason.includes("delivery window")),
  );
  assert.equal(result.intervention.action, "Review current assignment");
});

test("schedule-driven HIGH without assignment signals keeps the ETA/window action", () => {
  const result = analyzeDeliveryRisk(
    riskInput({
      delivery: {
        deliveryWindowEnd: new Date("2026-11-12T12:30:00.000Z"),
      },
    }),
  );
  assert.equal(result.riskLevel, "HIGH");
  assert.equal(result.intervention.action, "Review ETA and delivery window");
});

test("an eligible reassignment recommendation keeps Review reassignment over schedule signals", () => {
  const truck = {
    id: "truck-1",
    organizationId: "org-a",
    unitNumber: "TR-1",
    status: "OUT_OF_SERVICE",
    deactivatedAt: null,
    capacityKg: 10000,
    vehicleType: null,
  };
  const driver = {
    id: "driver-1",
    organizationId: "org-a",
    name: "Driver One",
    status: "AVAILABLE",
  };
  const replacementTruck = {
    id: "truck-2",
    organizationId: "org-a",
    unitNumber: "TR-2",
    status: "AVAILABLE",
    deactivatedAt: null,
    capacityKg: 12000,
    vehicleType: null,
  };
  const replacementDriver = {
    id: "driver-2",
    organizationId: "org-a",
    name: "Driver Two",
    status: "AVAILABLE",
  };
  const result = analyzeDeliveryRisk(
    riskInput({
      truck: { status: "OUT_OF_SERVICE" },
      delivery: {
        deliveryWindowEnd: new Date("2026-11-12T14:00:00.000Z"),
      },
      input: {
        trucks: [truck, replacementTruck],
        drivers: [driver, replacementDriver],
        activeAssignments: [
          {
            id: "assignment-1",
            deliveryId: "delivery-1",
            loadId: "load-1",
            truckId: truck.id,
            driverId: driver.id,
            endedAt: null,
          },
        ],
      },
    }),
  );
  assert.equal(result.riskLevel, "HIGH");
  assert.equal(result.intervention.action, "Review reassignment");
  assert.equal(result.intervention.recommended.truckUnitNumber, "TR-2");
});

test("MEDIUM stored-risk-only behavior is unchanged with no intervention action", () => {
  const result = analyzeDeliveryRisk(
    riskInput({
      delivery: { riskLevel: "MEDIUM" },
    }),
  );
  assert.equal(result.riskLevel, "MEDIUM");
  assert.equal(result.intervention.action, null);
});
