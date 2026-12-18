import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOperationalSignals,
  operationalSignalCategory,
  OPERATIONAL_SIGNALS_ACTIVE_STATUSES,
} from "../src/fleet/operational-signals.ts";
import {
  evaluateExtendedStop,
  measureStationaryObservation,
} from "../src/fleet/vehicle-motion.ts";

const NOW = new Date("2026-11-12T12:00:00.000Z");

function iso(minutesAgo) {
  return new Date(NOW.getTime() - minutesAgo * 60000).toISOString();
}

function locationView(overrides = {}) {
  return {
    value: { speedMilesPerHour: 55, latitude: 41.1, longitude: -87.6 },
    sourceTimestamp: iso(2),
    stale: false,
    conflict: false,
    providerKey: "samsara",
    ...overrides,
  };
}

function motionRead({ location = locationView(), samples = [] } = {}) {
  return {
    truckId: "truck-1",
    location,
    locationSamples: samples,
  };
}

test("no active assignment reports NO_ACTIVE_ASSIGNMENT without touching motion", () => {
  const view = buildOperationalSignals({
    hasActiveAssignment: false,
    motion: motionRead(),
    now: NOW,
  });
  assert.equal(view.state, "NOT_ASSESSED");
  assert.equal(view.reason, "NO_ACTIVE_ASSIGNMENT");
  assert.equal(view.stationaryMinutes, null);
});

test("assigned truck with no telemetry reports NO_TELEMATICS", () => {
  for (const motion of [null, undefined]) {
    const view = buildOperationalSignals({
      hasActiveAssignment: true,
      motion,
      now: NOW,
    });
    assert.equal(view.state, "NOT_ASSESSED");
    assert.equal(view.reason, "NO_TELEMATICS");
  }
});

test("motion read without a location reports NO_LOCATION_DATA", () => {
  const view = buildOperationalSignals({
    hasActiveAssignment: true,
    motion: motionRead({ location: null }),
    now: NOW,
  });
  assert.equal(view.state, "NOT_ASSESSED");
  assert.equal(view.reason, "NO_LOCATION_DATA");
});

test("stale location reports STALE_DATA and keeps last observed/provider", () => {
  const view = buildOperationalSignals({
    hasActiveAssignment: true,
    motion: motionRead({
      location: locationView({ stale: true, providerKey: "motive" }),
    }),
    now: NOW,
  });
  assert.equal(view.state, "NOT_ASSESSED");
  assert.equal(view.reason, "STALE_DATA");
  assert.equal(view.lastObservedAt, iso(2));
  assert.equal(view.providerKey, "motive");
});

test("conflicting location reports CONFLICTING_DATA", () => {
  const view = buildOperationalSignals({
    hasActiveAssignment: true,
    motion: motionRead({ location: locationView({ conflict: true }) }),
    now: NOW,
  });
  assert.equal(view.state, "NOT_ASSESSED");
  assert.equal(view.reason, "CONFLICTING_DATA");
});

test("moving vehicle reports MOVING with speed, last observed, and provider", () => {
  const view = buildOperationalSignals({
    hasActiveAssignment: true,
    motion: motionRead(),
    now: NOW,
  });
  assert.equal(view.state, "MOVING");
  assert.equal(view.reason, null);
  assert.equal(view.stationaryMinutes, null);
  assert.equal(view.speedMilesPerHour, 55);
  assert.equal(view.lastObservedAt, iso(2));
  assert.equal(view.providerKey, "samsara");
});

test("stationary vehicle reports STATIONARY with contiguous duration", () => {
  const samples = [30, 20, 10].map((minutesAgo) => ({
    value: { speedMilesPerHour: 0, latitude: 41.1, longitude: -87.6 },
    sourceTimestamp: iso(minutesAgo),
  }));
  const view = buildOperationalSignals({
    hasActiveAssignment: true,
    motion: motionRead({
      location: locationView({
        value: { speedMilesPerHour: 0, latitude: 41.1, longitude: -87.6 },
        sourceTimestamp: iso(2),
      }),
      samples,
    }),
    now: NOW,
  });
  assert.equal(view.state, "STATIONARY");
  assert.equal(view.stationaryMinutes, 30);
  assert.equal(view.speedMilesPerHour, 0);
});

test("location without usable speed reports INSUFFICIENT_LOCATION_DETAIL", () => {
  const view = buildOperationalSignals({
    hasActiveAssignment: true,
    motion: motionRead({
      location: locationView({ value: { latitude: 41.1, longitude: -87.6 } }),
    }),
    now: NOW,
  });
  assert.equal(view.state, "NOT_ASSESSED");
  assert.equal(view.reason, "INSUFFICIENT_LOCATION_DETAIL");
});

test("Motive kph speed normalizes to mph for display", () => {
  const view = buildOperationalSignals({
    hasActiveAssignment: true,
    motion: motionRead({
      location: locationView({
        value: { speedKph: 80, lat: 41.1, lon: -87.6 },
        providerKey: "motive",
      }),
    }),
    now: NOW,
  });
  assert.equal(view.state, "MOVING");
  assert.equal(view.speedMilesPerHour, 49.7);
  assert.equal(view.providerKey, "motive");
});

test("active-status set covers assigned in-flight statuses only", () => {
  assert.deepEqual(
    [...OPERATIONAL_SIGNALS_ACTIVE_STATUSES].sort(),
    ["ASSIGNED", "IN_TRANSIT", "PICKED_UP"],
  );
});

test("measureStationaryObservation is status-independent", () => {
  const samples = [30, 20, 10].map((minutesAgo) => ({
    value: { speedMilesPerHour: 0 },
    sourceTimestamp: iso(minutesAgo),
  }));
  const observation = measureStationaryObservation(
    motionRead({
      location: locationView({
        value: { speedMilesPerHour: 0 },
        sourceTimestamp: iso(2),
      }),
      samples,
    }),
    NOW,
  );
  assert.equal(observation.motionState, "STATIONARY");
  assert.equal(observation.stationaryMinutes, 30);
});

test("operationalSignalCategory groups views for summary and filtering", () => {
  const stationarySamples = [30, 20, 10].map((minutesAgo) => ({
    value: { speedMilesPerHour: 0 },
    sourceTimestamp: iso(minutesAgo),
  }));
  const stationaryView = buildOperationalSignals({
    hasActiveAssignment: true,
    motion: motionRead({
      location: locationView({
        value: { speedMilesPerHour: 0 },
        sourceTimestamp: iso(2),
      }),
      samples: stationarySamples,
    }),
    now: NOW,
  });
  assert.equal(operationalSignalCategory(stationaryView), "STATIONARY");

  const extendedSamples = [70, 60, 50].map((minutesAgo) => ({
    value: { speedMilesPerHour: 0 },
    sourceTimestamp: iso(minutesAgo),
  }));
  const extendedView = buildOperationalSignals({
    hasActiveAssignment: true,
    motion: motionRead({
      location: locationView({
        value: { speedMilesPerHour: 0 },
        sourceTimestamp: iso(2),
      }),
      samples: extendedSamples,
    }),
    now: NOW,
  });
  assert.equal(operationalSignalCategory(extendedView), "EXTENDED_STOP");

  assert.equal(
    operationalSignalCategory(
      buildOperationalSignals({
        hasActiveAssignment: true,
        motion: motionRead(),
        now: NOW,
      }),
    ),
    "MOVING",
  );
  assert.equal(
    operationalSignalCategory(
      buildOperationalSignals({
        hasActiveAssignment: false,
        motion: null,
        now: NOW,
      }),
    ),
    "NO_ACTIVE_ASSIGNMENT",
  );
  assert.equal(
    operationalSignalCategory(
      buildOperationalSignals({
        hasActiveAssignment: true,
        motion: null,
        now: NOW,
      }),
    ),
    "NO_SIGNAL_DATA",
  );
});

test("evaluateExtendedStop behavior is unchanged after refactor", () => {
  const extendedSamples = [70, 60, 50].map((minutesAgo) => ({
    value: { speedMilesPerHour: 0 },
    sourceTimestamp: iso(minutesAgo),
  }));
  const result = evaluateExtendedStop({
    delivery: {
      status: "IN_TRANSIT",
      eta: null,
      deliveryWindowEnd: null,
    },
    motion: motionRead({
      location: locationView({
        value: { speedMilesPerHour: 0 },
        sourceTimestamp: iso(2),
      }),
      samples: extendedSamples,
    }),
    now: NOW,
  });
  assert.equal(result.state, "EXTENDED");
  assert.equal(result.stationaryMinutes, 70);

  const moving = evaluateExtendedStop({
    delivery: { status: "PICKED_UP", eta: null, deliveryWindowEnd: null },
    motion: motionRead(),
    now: NOW,
  });
  assert.equal(moving.state, "MOVING");

  const notApplicable = evaluateExtendedStop({
    delivery: { status: "ASSIGNED", eta: null, deliveryWindowEnd: null },
    motion: motionRead(),
    now: NOW,
  });
  assert.equal(notApplicable.state, "NOT_ASSESSED");
  assert.equal(notApplicable.reason, "NOT_APPLICABLE_STATUS");
});
