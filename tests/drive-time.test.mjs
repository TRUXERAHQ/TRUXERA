import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_REQUIRED_DRIVE_MINUTES,
  parseDeliveryDriveTimeInput,
  parseLoadInput,
} from "../src/fleet/operations-validation.ts";
import { createLoadWithDeliveries } from "../src/fleet/operations-service.ts";
import { evaluateHosDriveRisk } from "../src/integrations/hos.ts";

function loadForm(stopCount = 1, driveMinutes = []) {
  const form = new FormData();
  form.set("reference", "load-1");
  form.set("customerName", "Northwind");
  form.set("pickupAddress", "1 Warehouse Road");
  for (let i = 0; i < stopCount; i += 1) {
    form.append("stopRecipientName", `Recipient ${i + 1}`);
    form.append("stopReference", `stop-${i + 1}`);
    form.append("stopDestinationAddress", `Stop ${i + 1} address`);
    if (driveMinutes[i] !== undefined) {
      form.append("stopRequiredDriveMinutes", driveMinutes[i]);
    }
  }
  return form;
}

// ---------- parseLoadInput: requiredDriveMinutes ----------

test("required driving time omitted stays null for every stop", () => {
  const parsed = parseLoadInput(loadForm());
  assert.equal("error" in parsed, false);
  assert.equal(parsed.input.deliveries[0].requiredDriveMinutes, null);
});

test("valid required driving time parses per stop", () => {
  const parsed = parseLoadInput(loadForm(2, ["125", ""]));
  assert.equal("error" in parsed, false);
  assert.equal(parsed.input.deliveries[0].requiredDriveMinutes, 125);
  assert.equal(parsed.input.deliveries[1].requiredDriveMinutes, null);
});

test("zero required driving time is accepted", () => {
  const parsed = parseLoadInput(loadForm(1, ["0"]));
  assert.equal("error" in parsed, false);
  assert.equal(parsed.input.deliveries[0].requiredDriveMinutes, 0);
});

test("negative required driving time is rejected", () => {
  const parsed = parseLoadInput(loadForm(1, ["-30"]));
  assert.equal("error" in parsed, true);
});

test("fractional required driving time is rejected", () => {
  const parsed = parseLoadInput(loadForm(1, ["1.5"]));
  assert.equal("error" in parsed, true);
});

test("non-numeric required driving time is rejected", () => {
  const parsed = parseLoadInput(loadForm(1, ["two hours"]));
  assert.equal("error" in parsed, true);
});

test("excessive required driving time is rejected", () => {
  const parsed = parseLoadInput(
    loadForm(1, [String(MAX_REQUIRED_DRIVE_MINUTES + 1)]),
  );
  assert.equal("error" in parsed, true);

  const parsedLimit = parseLoadInput(
    loadForm(1, [String(MAX_REQUIRED_DRIVE_MINUTES)]),
  );
  assert.equal("error" in parsedLimit, false);
  assert.equal(
    parsedLimit.input.deliveries[0].requiredDriveMinutes,
    MAX_REQUIRED_DRIVE_MINUTES,
  );
});

test("partial required driving time values across stops are rejected", () => {
  const parsed = parseLoadInput(loadForm(2, ["60"]));
  assert.equal("error" in parsed, true);
});

// ---------- parseDeliveryDriveTimeInput (edit path) ----------

test("single-stop drive time edit: blank clears to null", () => {
  const form = new FormData();
  form.set("requiredDriveMinutes", "");
  const parsed = parseDeliveryDriveTimeInput(form);
  assert.deepEqual(parsed, { input: null });
});

test("single-stop drive time edit: valid minutes persist", () => {
  const form = new FormData();
  form.set("requiredDriveMinutes", "95");
  const parsed = parseDeliveryDriveTimeInput(form);
  assert.deepEqual(parsed, { input: 95 });
});

test("single-stop drive time edit: invalid values rejected", () => {
  for (const bad of ["-5", "1.5", "abc", String(MAX_REQUIRED_DRIVE_MINUTES + 1)]) {
    const form = new FormData();
    form.set("requiredDriveMinutes", bad);
    const parsed = parseDeliveryDriveTimeInput(form);
    assert.equal("error" in parsed, true, `expected rejection for ${bad}`);
  }
});

// ---------- persistence through createLoadWithDeliveries ----------

test("requiredDriveMinutes flows from stop input into delivery creation", async () => {
  const parsed = parseLoadInput(loadForm(1, ["75"]));
  assert.equal("error" in parsed, false);

  const savedStops = [];
  await createLoadWithDeliveries(parsed.input, {
    async createLoad() {
      return { id: "load-1" };
    },
    async createDelivery(loadId, stopNumber, stop) {
      savedStops.push({ loadId, stopNumber, ...stop });
      return { id: `delivery-${stopNumber}` };
    },
    async createInitialStatusEvent() {},
  });

  assert.equal(savedStops.length, 1);
  assert.equal(savedStops[0].requiredDriveMinutes, 75);
});

// ---------- minutes → milliseconds boundary + HOS states ----------

function currentHos(driveRemainingMs) {
  return {
    kind: "current",
    providerKey: "samsara",
    dutyStatus: "driving",
    clocks: {
      driveRemainingMs,
      shiftRemainingMs: null,
      cycleRemainingMs: null,
      timeUntilBreakMs: null,
    },
    sourceTimestamp: new Date().toISOString(),
    stale: false,
    conflict: false,
  };
}

test("minutes convert to milliseconds at the HOS boundary: 125m vs 2h remaining is AT_RISK", () => {
  const requiredMinutes = 125;
  const result = evaluateHosDriveRisk({
    hos: currentHos(2 * 60 * 60 * 1000), // 120 minutes remaining
    requiredDrivingTimeMs: requiredMinutes * 60_000,
  });
  assert.equal(result.state, "AT_RISK");
});

test("sufficient HOS drive time is CLEAR", () => {
  const result = evaluateHosDriveRisk({
    hos: currentHos(3 * 60 * 60 * 1000),
    requiredDrivingTimeMs: 125 * 60_000,
  });
  assert.equal(result.state, "CLEAR");
});

test("equal drive remaining and required time stays AT_RISK", () => {
  const requiredMinutes = 90;
  const result = evaluateHosDriveRisk({
    hos: currentHos(requiredMinutes * 60_000),
    requiredDrivingTimeMs: requiredMinutes * 60_000,
  });
  assert.equal(result.state, "AT_RISK");
});

test("missing required drive time yields UNAVAILABLE, never fabricated", () => {
  const result = evaluateHosDriveRisk({
    hos: currentHos(3 * 60 * 60 * 1000),
    requiredDrivingTimeMs: null,
  });
  assert.equal(result.state, "UNAVAILABLE");
});

test("stale HOS still returns STALE regardless of required time", () => {
  const hos = { ...currentHos(3 * 60 * 60 * 1000), stale: true };
  const result = evaluateHosDriveRisk({
    hos,
    requiredDrivingTimeMs: 60 * 60 * 1000,
  });
  assert.equal(result.state, "STALE");
});

test("unavailable HOS still returns UNAVAILABLE", () => {
  const result = evaluateHosDriveRisk({
    hos: { kind: "unavailable" },
    requiredDrivingTimeMs: 60 * 60 * 1000,
  });
  assert.equal(result.state, "UNAVAILABLE");
});

test("ETA presence does not create a required drive time", () => {
  // A stop with an ETA but no requiredDriveMinutes must keep the field null —
  // the evaluator receives null and reports UNAVAILABLE, never ETA-now.
  const form = loadForm();
  form.append("stopEta", "2030-01-01T12:00");
  const parsed = parseLoadInput(form);
  assert.equal("error" in parsed, false);
  assert.equal(parsed.input.deliveries[0].requiredDriveMinutes, null);

  const result = evaluateHosDriveRisk({
    hos: currentHos(3 * 60 * 60 * 1000),
    requiredDrivingTimeMs:
      parsed.input.deliveries[0].requiredDriveMinutes === null
        ? null
        : parsed.input.deliveries[0].requiredDriveMinutes * 60_000,
  });
  assert.equal(result.state, "UNAVAILABLE");
});
