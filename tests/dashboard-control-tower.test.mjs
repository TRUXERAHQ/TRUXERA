import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const pageSource = readFileSync("app/page.tsx", "utf8");
const controlTowerSource = readFileSync(
  "app/dashboard/control-tower.tsx",
  "utf8",
);

test("root dashboard preserves auth, subscription, and operational data flow", () => {
  assert.ok(pageSource.includes("const session = await auth()"));
  assert.ok(pageSource.includes("checkOperationalAccess"));
  assert.ok(pageSource.includes("getDashboardData"));
  assert.ok(pageSource.includes("getDispatchBoardForOrganization"));
  assert.ok(pageSource.includes("analyzeDeliveryRisksForOrganization"));
  assert.ok(pageSource.includes("getDashboardMetrics"));
  assert.ok(pageSource.includes("<ControlTowerDashboard"));
});

test("control tower prioritizes risk, recommendation, operations, and states", () => {
  assert.ok(controlTowerSource.includes("At-Risk Deliveries"));
  assert.ok(controlTowerSource.includes("TRUXERA RECOMMENDS"));
  assert.ok(
    controlTowerSource.includes(
      "Risk: Low — No recovery action required",
    ),
  );
  assert.ok(
    controlTowerSource.includes(
      "dispatcher remains the final decision-maker",
    ),
  );
  assert.ok(controlTowerSource.includes("Fleet / Load Operations"));
  assert.ok(controlTowerSource.includes("No integration data"));
  assert.ok(controlTowerSource.includes("DashboardLoadingState"));
});
