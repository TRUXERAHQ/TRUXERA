import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateHosDriveRisk,
  formatDutyStatus,
  formatHosDurationMs,
  formatHosDurationSeconds,
  formatHosFreshness,
  normalizeDriverDutySignal,
} from "../src/integrations/hos.ts";

const NOW = new Date("2026-12-16T12:00:00Z");

const samsaraValue = {
  status: "driving",
  driveRemainingDurationMs: 4320000,
  shiftRemainingDurationMs: 28800000,
  cycleRemainingDurationMs: 50400000,
  timeUntilBreakDurationMs: 7200000,
};

const motiveValue = {
  date: "2026-12-15",
  drivingDurationSeconds: 28800,
  onDutyDurationSeconds: 36000,
  offDutyDurationSeconds: 28800,
  sleeperDurationSeconds: 25200,
  waitingDurationSeconds: 3600,
};

function currentHos(overrides = {}) {
  return {
    kind: "current",
    providerKey: "samsara",
    dutyStatus: "driving",
    clocks: {
      driveRemainingMs: 4320000,
      shiftRemainingMs: 28800000,
      cycleRemainingMs: 50400000,
      timeUntilBreakMs: 7200000,
    },
    sourceTimestamp: NOW.toISOString(),
    stale: false,
    conflict: false,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// normalizeDriverDutySignal
// ---------------------------------------------------------------------------

test("samsara clock shape normalizes to current view with all clocks", () => {
  const view = normalizeDriverDutySignal({
    providerKey: "samsara",
    value: samsaraValue,
    sourceTimestamp: NOW.toISOString(),
    stale: false,
    conflict: false,
  });
  assert.equal(view.kind, "current");
  assert.equal(view.dutyStatus, "driving");
  assert.equal(view.clocks.driveRemainingMs, 4320000);
  assert.equal(view.clocks.shiftRemainingMs, 28800000);
  assert.equal(view.clocks.cycleRemainingMs, 50400000);
  assert.equal(view.clocks.timeUntilBreakMs, 7200000);
});

test("missing optional clock fields stay absent, never fabricated", () => {
  const view = normalizeDriverDutySignal({
    providerKey: "samsara",
    value: { status: "onDuty" },
    sourceTimestamp: NOW.toISOString(),
    stale: true,
    conflict: false,
  });
  assert.equal(view.kind, "current");
  assert.equal(view.dutyStatus, "onDuty");
  assert.equal(view.clocks.driveRemainingMs, null);
  assert.equal(view.clocks.timeUntilBreakMs, null);
  assert.equal(view.stale, true);
});

test("non-numeric clock values are rejected, not coerced", () => {
  const view = normalizeDriverDutySignal({
    providerKey: "samsara",
    value: { status: "driving", driveRemainingDurationMs: "3600000" },
    sourceTimestamp: NOW.toISOString(),
    stale: false,
    conflict: false,
  });
  assert.equal(view.kind, "current");
  assert.equal(view.clocks.driveRemainingMs, null);
});

test("motive daily totals normalize to historical, never current clocks", () => {
  const view = normalizeDriverDutySignal({
    providerKey: "motive",
    value: motiveValue,
    sourceTimestamp: NOW.toISOString(),
    stale: false,
    conflict: false,
  });
  assert.equal(view.kind, "historical");
  assert.equal(view.date, "2026-12-15");
  assert.equal(view.totals.drivingSeconds, 28800);
  assert.equal(view.totals.sleeperSeconds, 25200);
});

test("malformed and empty values return unavailable", () => {
  for (const value of [null, undefined, "driving", 42, [], {}, { foo: "bar" }]) {
    const view = normalizeDriverDutySignal({
      providerKey: "samsara",
      value,
      sourceTimestamp: NOW.toISOString(),
      stale: false,
      conflict: false,
    });
    assert.equal(view.kind, "unavailable", `value=${JSON.stringify(value)}`);
  }
});

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

test("formatHosDurationMs renders compact honest durations", () => {
  assert.equal(formatHosDurationMs(null), "—");
  assert.equal(formatHosDurationMs(-5), "—");
  assert.equal(formatHosDurationMs(0), "0m");
  assert.equal(formatHosDurationMs(3000000), "50m");
  assert.equal(formatHosDurationMs(3600000), "1h");
  assert.equal(formatHosDurationMs(4500000), "1h 15m");
  assert.equal(formatHosDurationMs(7380000), "2h 3m");
});

test("formatHosDurationSeconds converts seconds to ms presentation", () => {
  assert.equal(formatHosDurationSeconds(null), "—");
  assert.equal(formatHosDurationSeconds(28800), "8h");
  assert.equal(formatHosDurationSeconds(7500), "2h 5m");
});

test("formatDutyStatus maps provider statuses and keeps unknowns honest", () => {
  assert.equal(formatDutyStatus("driving"), "Driving");
  assert.equal(formatDutyStatus("onDuty"), "On Duty");
  assert.equal(formatDutyStatus("off_duty"), "Off Duty");
  assert.equal(formatDutyStatus("sleeper"), "Sleeper");
  assert.equal(formatDutyStatus("waiting"), "Waiting");
  assert.equal(formatDutyStatus(null), "Unknown");
  assert.equal(formatDutyStatus("customState"), "customState");
});

test("formatHosFreshness reports compact relative time", () => {
  assert.equal(formatHosFreshness(NOW.toISOString(), NOW), "just now");
  assert.equal(
    formatHosFreshness(new Date(NOW.getTime() - 8 * 60000).toISOString(), NOW),
    "8 min ago",
  );
  assert.equal(
    formatHosFreshness(new Date(NOW.getTime() - 90 * 60000).toISOString(), NOW),
    "1h 30m ago",
  );
  assert.equal(formatHosFreshness("not-a-date", NOW), "unknown time");
});

// ---------------------------------------------------------------------------
// evaluateHosDriveRisk
// ---------------------------------------------------------------------------

test("drive remaining comfortably above required is CLEAR", () => {
  const risk = evaluateHosDriveRisk({
    hos: currentHos(),
    requiredDrivingTimeMs: 3600000, // 1h required vs 1h12m remaining
  });
  assert.equal(risk.state, "CLEAR");
  assert.equal(risk.detail, null);
});

test("drive remaining below required is AT_RISK with dispatcher detail", () => {
  const risk = evaluateHosDriveRisk({
    hos: currentHos({
      clocks: { ...currentHos().clocks, driveRemainingMs: 4320000 }, // 1h12m
    }),
    requiredDrivingTimeMs: 7500000, // 2h5m
  });
  assert.equal(risk.state, "AT_RISK");
  assert.match(risk.detail, /1h 12m/);
  assert.match(risk.detail, /2h 5m/);
  assert.match(risk.detail, /Review recovery/);
});

test("equal remaining and required is AT_RISK (zero margin)", () => {
  const risk = evaluateHosDriveRisk({
    hos: currentHos({
      clocks: { ...currentHos().clocks, driveRemainingMs: 3600000 },
    }),
    requiredDrivingTimeMs: 3600000,
  });
  assert.equal(risk.state, "AT_RISK");
});

test("stale HOS is STALE and never produces a risk verdict", () => {
  const risk = evaluateHosDriveRisk({
    hos: currentHos({ stale: true }),
    requiredDrivingTimeMs: 999999999,
  });
  assert.equal(risk.state, "STALE");
  assert.equal(risk.detail, null);
});

test("unavailable HOS (none or motive historical) is UNAVAILABLE", () => {
  assert.equal(
    evaluateHosDriveRisk({
      hos: { kind: "unavailable" },
      requiredDrivingTimeMs: 3600000,
    }).state,
    "UNAVAILABLE",
  );
  const historical = normalizeDriverDutySignal({
    providerKey: "motive",
    value: motiveValue,
    sourceTimestamp: NOW.toISOString(),
    stale: false,
    conflict: false,
  });
  assert.equal(
    evaluateHosDriveRisk({
      hos: historical,
      requiredDrivingTimeMs: 3600000,
    }).state,
    "UNAVAILABLE",
  );
});

test("missing or invalid required driving time is UNAVAILABLE", () => {
  for (const required of [null, undefined, -1, Number.NaN, Infinity]) {
    assert.equal(
      evaluateHosDriveRisk({ hos: currentHos(), requiredDrivingTimeMs: required })
        .state,
      "UNAVAILABLE",
      `required=${required}`,
    );
  }
});

test("zero remaining drive time with positive requirement is AT_RISK", () => {
  const risk = evaluateHosDriveRisk({
    hos: currentHos({
      clocks: { ...currentHos().clocks, driveRemainingMs: 0 },
    }),
    requiredDrivingTimeMs: 1,
  });
  assert.equal(risk.state, "AT_RISK");
});

test("missing drive clock is UNAVAILABLE even with required time", () => {
  const risk = evaluateHosDriveRisk({
    hos: currentHos({
      clocks: { ...currentHos().clocks, driveRemainingMs: null },
    }),
    requiredDrivingTimeMs: 3600000,
  });
  assert.equal(risk.state, "UNAVAILABLE");
});

test("zero required driving time is CLEAR", () => {
  const risk = evaluateHosDriveRisk({
    hos: currentHos(),
    requiredDrivingTimeMs: 0,
  });
  assert.equal(risk.state, "CLEAR");
});
