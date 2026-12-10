import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  pickSafeIntegrationConfig,
  STAFF_SAFE_CONFIG_KEYS,
} from "../src/integrations/staff-view.ts";

const pageSource = readFileSync(
  "app/admin/integrations/[integrationId]/page.tsx",
  "utf8",
);
const dataSource = readFileSync("src/prisma/integration-data.ts", "utf8");

test("staff page is gated by requireTruxeraStaff before any data access", () => {
  const guardIndex = pageSource.indexOf("requireTruxeraStaff()");
  const dataIndex = pageSource.indexOf("getIntegrationDetailForStaff(");
  assert.ok(guardIndex !== -1, "page must call requireTruxeraStaff");
  assert.ok(dataIndex !== -1, "page must call getIntegrationDetailForStaff");
  assert.ok(
    guardIndex < dataIndex,
    "staff guard must run before the data fetch",
  );
});

test("staff page performs no mutations or credential exposure", () => {
  for (const forbidden of [
    "connectIntegrationTokenAction",
    "disconnectIntegration",
    "ciphertext",
    "accessToken",
    "refreshToken",
    "webhookToken",
    "clientSecret",
    "INTEGRATION_CREDENTIALS_KEY",
  ]) {
    assert.equal(
      pageSource.includes(forbidden),
      false,
      `admin page must not reference ${forbidden}`,
    );
  }
});

test("staff data function intentionally skips org-membership authorization", () => {
  // Extract the function body and confirm it does NOT call the customer
  // org-membership helpers — cross-org visibility is the point, gated
  // entirely by requireTruxeraStaff at the page boundary.
  const start = dataSource.indexOf(
    "export async function getIntegrationDetailForStaff",
  );
  assert.ok(start !== -1);
  const end = dataSource.indexOf("export type WebhookIngestResult", start);
  const body = dataSource.slice(start, end);
  for (const forbidden of [
    "getMembershipForUserInOrganization",
    "authorizeOrgRead",
    "authorizeOrgAdmin",
    "canReadIntegrations",
    "canAdministerIntegrations",
  ]) {
    assert.equal(
      body.includes(forbidden),
      false,
      `staff data function must not use ${forbidden}`,
    );
  }
  // It must select only non-secret credential fields.
  assert.ok(body.includes('select("hint", "expiresAt", "revokedAt")'));
});

test("pickSafeIntegrationConfig keeps only whitelisted scalar keys", () => {
  const config = {
    statsTypes: "gps,engineStates",
    includeHos: true,
    baseUrl: "https://api.example.com",
    locationsVersion: 2,
    tenantId: "acme",
    environment: "sandbox",
    // Secrets-adjacent keys that must never surface:
    stateHash: "abc123",
    webhookTokenHash: "def456",
    oauthClientSecret: "super-secret",
    nested: { token: "nope" },
    list: ["a", "b"],
    nullValue: null,
  };
  const safe = pickSafeIntegrationConfig(JSON.stringify(config));
  assert.deepEqual(safe, {
    statsTypes: "gps,engineStates",
    includeHos: true,
    baseUrl: "https://api.example.com",
    locationsVersion: 2,
    tenantId: "acme",
    environment: "sandbox",
  });
  assert.ok(!("stateHash" in safe));
  assert.ok(!("webhookTokenHash" in safe));
  assert.ok(!("oauthClientSecret" in safe));
  assert.ok(!("nested" in safe));
  assert.ok(!("list" in safe));
});

test("pickSafeIntegrationConfig accepts parsed objects and fails closed", () => {
  assert.deepEqual(pickSafeIntegrationConfig({ includeHos: false }), {
    includeHos: false,
  });
  assert.deepEqual(pickSafeIntegrationConfig(null), {});
  assert.deepEqual(pickSafeIntegrationConfig(undefined), {});
  assert.deepEqual(pickSafeIntegrationConfig(""), {});
  assert.deepEqual(pickSafeIntegrationConfig("not json"), {});
  assert.deepEqual(pickSafeIntegrationConfig([1, 2, 3]), {});
  assert.deepEqual(pickSafeIntegrationConfig(42), {});
  // Unknown keys dropped even when scalar.
  assert.deepEqual(pickSafeIntegrationConfig({ password: "x" }), {});
});

test("whitelist contains only documented non-secret keys", () => {
  for (const key of STAFF_SAFE_CONFIG_KEYS) {
    assert.ok(
      !/secret|token|key|hash|password|credential/i.test(key),
      `config key ${key} looks secret-adjacent`,
    );
  }
});
