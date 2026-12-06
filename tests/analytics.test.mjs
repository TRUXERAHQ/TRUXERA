import assert from "node:assert/strict";
import test from "node:test";
import { buildOperationalAnalytics } from "../src/dashboard/analytics.ts";

const NOW = new Date("2026-12-06T12:00:00Z"); // Sunday; current week starts Mon 2026-11-30

function delivery(overrides = {}) {
  return {
    delivery: {
      id: "d1",
      loadId: "l1",
      loadReference: "LOAD-1",
      customerName: "Acme",
      reference: "REF-1",
      stopNumber: 1,
      recipientName: "Receiver",
      status: "DELIVERED",
      eta: null,
      deliveredAt: new Date("2026-12-02T10:00:00Z"),
      createdAt: new Date("2026-12-01T08:00:00Z"),
      deliveryWindowStart: null,
      deliveryWindowEnd: new Date("2026-12-02T09:00:00Z"),
      ...overrides.delivery,
    },
    assignments: overrides.assignments ?? [],
    events: overrides.events ?? [],
    riskLevel: null,
    projectedDelay: false,
    downstreamEntries: [],
  };
}

function assignment(overrides = {}) {
  return {
    id: "a1",
    truckId: "t1",
    driverId: "dr1",
    assignedAt: new Date("2026-12-01T09:00:00Z"),
    endedAt: new Date("2026-12-02T08:00:00Z"),
    endReason: "Reassigned from truck T-1 · Reason: breakdown",
    truck: { unitNumber: "T-1", vin: null, capacityKg: null, status: "ON_ROUTE" },
    driver: { name: "Driver One", status: "ON_DUTY" },
    ...overrides,
  };
}

test("delivery trend buckets delivered, late, and failed by operational day", () => {
  const inputs = [
    delivery({
      assignments: [
        assignment(),
        assignment({
          id: "a2",
          truckId: "t2",
          driverId: "dr2",
          assignedAt: new Date("2026-12-02T08:05:00Z"),
          endedAt: null,
          endReason: null,
          truck: { unitNumber: "T-2", vin: null, capacityKg: null, status: "ON_ROUTE" },
          driver: { name: "Driver Two", status: "ON_DUTY" },
        }),
      ],
    }),
    delivery({
      delivery: {
        id: "d2",
        status: "FAILED",
        deliveredAt: null,
        deliveryWindowEnd: null,
      },
      events: [
        {
          type: "STATUS_CHANGED",
          toStatus: "FAILED",
          note: null,
          occurredAt: new Date("2026-12-03T15:00:00Z"),
        },
      ],
    }),
  ];

  const analytics = buildOperationalAnalytics({
    deliveries: inputs,
    timezone: "UTC",
    now: NOW,
    trendDays: 30,
    recoveryWeekCount: 8,
  });

  assert.equal(analytics.deliveryTrend.length, 30);
  const dec2 = analytics.deliveryTrend.find((p) => p.date === "2026-12-02");
  const dec3 = analytics.deliveryTrend.find((p) => p.date === "2026-12-03");
  assert.equal(dec2.delivered, 1);
  assert.equal(dec2.late, 1); // deliveredAt 10:00 > windowEnd 09:00
  assert.equal(dec2.failed, 0);
  assert.equal(dec3.failed, 1);
  assert.equal(dec3.delivered, 0);
});

test("recovery trend counts weekly actions and real outcomes", () => {
  const inputs = [
    delivery({
      assignments: [
        assignment(),
        assignment({
          id: "a2",
          truckId: "t2",
          driverId: "dr2",
          assignedAt: new Date("2026-12-02T08:05:00Z"),
          endedAt: null,
          endReason: null,
          truck: { unitNumber: "T-2", vin: null, capacityKg: null, status: "ON_ROUTE" },
          driver: { name: "Driver Two", status: "ON_DUTY" },
        }),
      ],
    }),
  ];

  const analytics = buildOperationalAnalytics({
    deliveries: inputs,
    timezone: "UTC",
    now: NOW,
    trendDays: 7,
    recoveryWeekCount: 8,
  });

  assert.equal(analytics.recoveryTrend.length, 8);
  const currentWeek = analytics.recoveryTrend.at(-1);
  assert.equal(currentWeek.actions, 1);
  assert.equal(currentWeek.outcomes.successful, 1);
  assert.equal(currentWeek.outcomes.unresolved, 0);

  const olderWeeks = analytics.recoveryTrend.slice(0, -1);
  assert.ok(
    olderWeeks.every((week) => week.actions === 0),
    "no recovery actions should appear outside the action week",
  );
});
