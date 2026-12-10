import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { filterStaffIntegrations } from "../src/integrations/staff-view.ts";

const pageSource = readFileSync("app/admin/integrations/page.tsx", "utf8");
const detailSource = readFileSync(
  "app/admin/integrations/[integrationId]/page.tsx",
  "utf8",
);
const dataSource = readFileSync("src/prisma/integration-data.ts", "utf8");

const items = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    organization: { id: "org-a", name: "Acme", slug: "acme" },
    providerKey: "samsara",
    displayName: "Samsara Fleet",
    type: "GPS_TELEMATICS",
    status: "CONNECTED",
    health: "HEALTHY",
    authKind: "OAUTH2",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    lastSyncAt: "2026-01-02T00:00:00.000Z",
    lastSuccessfulSyncAt: "2026-01-02T00:00:00.000Z",
    consecutiveFailures: 0,
    expectedSyncIntervalMinutes: 30,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    organization: { id: "org-b", name: "Beta", slug: "beta" },
    providerKey: "motive",
    displayName: "Motive Fleet",
    type: "GPS_TELEMATICS",
    status: "ERROR",
    health: "ERROR",
    authKind: "API_KEY_BEARER",
    createdAt: "2026-01-03T00:00:00.000Z",
    updatedAt: "2026-01-04T00:00:00.000Z",
    lastSyncAt: null,
    lastSuccessfulSyncAt: null,
    consecutiveFailures: 3,
    expectedSyncIntervalMinutes: 30,
  },
];

test("staff list page is gated before any data access", () => {
  const guardIndex = pageSource.indexOf("requireTruxeraStaff()");
  const dataIndex = pageSource.indexOf("listIntegrationsForStaff(");
  assert.ok(guardIndex !== -1, "page must call requireTruxeraStaff");
  assert.ok(dataIndex !== -1, "page must call listIntegrationsForStaff");
  assert.ok(
    guardIndex < dataIndex,
    "staff guard must run before the data fetch",
  );
});

test("staff list page links rows to the existing detail route", () => {
  assert.ok(
    pageSource.includes("/admin/integrations/${item.id}"),
    "rows must link to /admin/integrations/[integrationId]",
  );
});

test("staff list page exposes no secrets or mutations", () => {
  for (const forbidden of [
    "connectIntegrationTokenAction",
    "disconnectIntegration",
    "syncIntegrationNow",
    "ciphertext",
    "accessToken",
    "refreshToken",
    "webhookToken",
    "clientSecret",
    "INTEGRATION_CREDENTIALS_KEY",
    "config:",
    "credential",
  ]) {
    assert.equal(
      pageSource.includes(forbidden),
      false,
      `admin list page must not reference ${forbidden}`,
    );
  }
});

test("staff list data function skips org-membership authorization", () => {
  const start = dataSource.indexOf("export async function listIntegrationsForStaff");
  assert.ok(start !== -1);
  const end = dataSource.indexOf("export type WebhookIngestResult", start);
  const body = dataSource.slice(start, end);
  for (const forbidden of [
    "getMembershipForUserInOrganization",
    "authorizeOrgRead",
    "authorizeOrgAdmin",
    "canReadIntegrations",
    "canAdministerIntegrations",
    "ciphertext",
    "webhookTokenHash",
    "config",
  ]) {
    assert.equal(
      body.includes(forbidden),
      false,
      `staff list function must not use/select ${forbidden}`,
    );
  }
});

test("filterStaffIntegrations filters by org, provider, status, health", () => {
  assert.equal(filterStaffIntegrations(items, {}).length, 2);
  assert.deepEqual(
    filterStaffIntegrations(items, { organizationId: "org-b" }).map((i) => i.id),
    ["22222222-2222-4222-8222-222222222222"],
  );
  assert.deepEqual(
    filterStaffIntegrations(items, { providerKey: "SAMSARA" }).map((i) => i.id),
    ["11111111-1111-4111-8111-111111111111"],
  );
  assert.deepEqual(
    filterStaffIntegrations(items, { status: "error" }).map((i) => i.id),
    ["22222222-2222-4222-8222-222222222222"],
  );
  assert.deepEqual(
    filterStaffIntegrations(items, { health: "HEALTHY" }).map((i) => i.id),
    ["11111111-1111-4111-8111-111111111111"],
  );
  // Combined filters intersect.
  assert.equal(
    filterStaffIntegrations(items, {
      providerKey: "samsara",
      status: "ERROR",
    }).length,
    0,
  );
  // Unknown values match nothing rather than erroring.
  assert.equal(
    filterStaffIntegrations(items, { status: "NOPE" }).length,
    0,
  );
});

test("detail page guard remains intact alongside the list page", () => {
  const guardIndex = detailSource.indexOf("requireTruxeraStaff()");
  const dataIndex = detailSource.indexOf("getIntegrationDetailForStaff(");
  assert.ok(guardIndex !== -1 && guardIndex < dataIndex);
});
