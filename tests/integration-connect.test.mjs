import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  credentialHint,
  parseIntegrationCredentialInput,
} from "../src/integrations/auth.ts";
import { buildConnectConfig } from "../app/dashboard/settings/integration-config.ts";

const actionsSource = readFileSync(
  new URL("../app/dashboard/settings/integration-actions.ts", import.meta.url),
  "utf8",
);
const panelSource = readFileSync(
  new URL("../app/dashboard/settings/integration-connect.tsx", import.meta.url),
  "utf8",
);
const dataSource = readFileSync(
  new URL("../src/prisma/integration-data.ts", import.meta.url),
  "utf8",
);

test("API token action payload parses as API_KEY_BEARER credential", () => {
  const parsed = parseIntegrationCredentialInput({
    authKind: "API_KEY_BEARER",
    apiKey: "samsara-api-token-1234",
    accessToken: "samsara-bearer-token-5678",
  });
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.credential.kind, "API_KEY_BEARER");
    assert.equal(parsed.credential.accessToken, "samsara-bearer-token-5678");
  }
});

test("API_KEY_BEARER credential requires apiKey and accessToken", () => {
  const missingToken = parseIntegrationCredentialInput({
    authKind: "API_KEY_BEARER",
    apiKey: "samsara-api-token-1234",
    accessToken: "",
  });
  assert.equal(missingToken.ok, false);

  const shortToken = parseIntegrationCredentialInput({
    authKind: "API_KEY_BEARER",
    apiKey: "samsara-api-token-1234",
    accessToken: "short",
  });
  assert.equal(shortToken.ok, false);
});

test("credential hint exposes only the last four characters", () => {
  const hint = credentialHint({
    kind: "API_KEY_BEARER",
    apiKey: "samsara-api-token-1234",
    accessToken: "samsara-bearer-token-5678",
  });
  assert.equal(hint, "…5678");
  assert.ok(!hint.includes("samsara-bearer-token"));
});

test("connect action enforces auth and delegates to connectIntegrationWithApiToken", () => {
  assert.match(actionsSource, /await auth\(\)/);
  assert.match(actionsSource, /redirect\("\/login"\)/);
  assert.match(actionsSource, /connectIntegrationWithApiToken\(/);
  assert.match(actionsSource, /isUuid\(organizationId\)/);
});

test("connect action never logs or returns the API token", () => {
  assert.doesNotMatch(actionsSource, /console\./);
  // The token is forwarded only inside the credential object.
  assert.match(actionsSource, /accessToken: apiToken/);
  assert.doesNotMatch(actionsSource, /return \{[^}]*apiToken/);
});

test("connect orchestration requires org admin and rejects OAuth payloads", () => {
  const fnStart = dataSource.indexOf("connectIntegrationWithApiToken");
  assert.ok(fnStart > -1);
  const fnBody = dataSource.slice(fnStart, fnStart + 12000);
  assert.match(fnBody, /authorizeOrgAdmin\(userId, organizationId\)/);
  assert.match(fnBody, /credential\.kind === "OAUTH2"/);
  assert.match(fnBody, /Only organization owners and admins/);
});

test("connect orchestration reuses existing row and never duplicates providers", () => {
  const fnStart = dataSource.indexOf("connectIntegrationWithApiToken");
  const fnBody = dataSource.slice(fnStart, fnStart + 12000);
  assert.match(fnBody, /providerKey: descriptor\.key/);
  assert.match(fnBody, /createIntegrationConnection\(/);
  assert.match(fnBody, /storeIntegrationCredential\(/);
  assert.match(fnBody, /already connected/);
  assert.match(fnBody, /\["CONNECTED", "SYNCING", "DEGRADED"\]/);
});

test("connect orchestration verifies before connecting and runs initial sync", () => {
  const fnStart = dataSource.indexOf("connectIntegrationWithApiToken");
  const fnBody = dataSource.slice(fnStart, fnStart + 12000);
  assert.match(fnBody, /connector\.verifyConnection/);
  assert.match(fnBody, /status: connected \? "CONNECTED" : "ERROR"/);
  assert.match(fnBody, /runSyncForIntegration\([\s\S]*?"INITIAL"/);
});

test("disconnect and sync actions delegate to existing pipeline functions", () => {
  assert.match(actionsSource, /disconnectIntegration\(/);
  assert.match(actionsSource, /runSyncForIntegration\([\s\S]*?"MANUAL"/);
  assert.match(actionsSource, /listSyncRunsForIntegration\(/);
  assert.match(actionsSource, /status === "RUNNING"/);
});

test("manual sync requires organization administration", () => {
  const fnStart = dataSource.indexOf("runSyncForIntegration");
  const fnBody = dataSource.slice(fnStart, fnStart + 8000);
  assert.match(fnBody, /authorizeOrgAdmin\(userId, organizationId\)/);
  assert.doesNotMatch(fnBody, /authorizeOrgRead\(userId, organizationId\)/);
});

test("integration admin authorization requires an active organization", () => {
  const fnStart = dataSource.indexOf("async function authorizeOrgAdmin");
  const fnBody = dataSource.slice(fnStart, fnStart + 1200);
  assert.match(fnBody, /isAccountWritable\(organization\.status\)/);

  const oauthStart = dataSource.indexOf(
    "export async function completeIntegrationOAuth",
  );
  const oauthBody = dataSource.slice(oauthStart, oauthStart + 8000);
  assert.match(
    oauthBody,
    /authorizeOrgAdmin\(input\.userId, organizationId\)/,
  );
});

test("token form uses password inputs and clears the token after submit", () => {
  assert.match(panelSource, /type="password"/);
  assert.match(panelSource, /autoComplete="off"/);
  assert.match(panelSource, /setApiToken\(""\)/);
  assert.match(panelSource, /setApiKey\(""\)/);
});

test("panel exposes connect, sync now, and disconnect actions", () => {
  assert.match(panelSource, /Connect \$\{displayName\}/);
  assert.match(panelSource, /Sync now/);
  assert.match(panelSource, /Confirm disconnect/);
  assert.match(panelSource, /router\.refresh\(\)/);
});

test("McLeod connect config defaults to sandbox base URL and tenant 2", () => {
  const result = buildConnectConfig("mcleod-track-and-trace", {});
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(
      result.config?.baseUrl,
      "https://api.mcleodsoftware.com/trackandtrace-sandbox",
    );
    assert.equal(result.config?.tenantId, "2");
  }
});

test("McLeod production environment requires a tenant ID", () => {
  const missing = buildConnectConfig("mcleod-track-and-trace", {
    environment: "production",
    tenantId: "",
  });
  assert.equal(missing.ok, false);

  const result = buildConnectConfig("mcleod-track-and-trace", {
    environment: "production",
    tenantId: "acme-transport",
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(
      result.config?.baseUrl,
      "https://api.mcleodsoftware.com/trackandtrace",
    );
    assert.equal(result.config?.tenantId, "acme-transport");
  }
});

test("McLeod connect config rejects invalid environment and tenant values", () => {
  assert.equal(
    buildConnectConfig("mcleod-track-and-trace", { environment: "staging" })
      .ok,
    false,
  );
  assert.equal(
    buildConnectConfig("mcleod-track-and-trace", {
      environment: "sandbox",
      tenantId: "bad tenant!",
    }).ok,
    false,
  );
});

test("non-McLeod providers get no config and reject config options", () => {
  const samsara = buildConnectConfig("samsara", {});
  assert.equal(samsara.ok, true);
  if (samsara.ok) assert.equal(samsara.config, undefined);

  assert.equal(
    buildConnectConfig("samsara", { environment: "production" }).ok,
    false,
  );
});

test("connect action validates config server-side and passes it through", () => {
  assert.match(actionsSource, /buildConnectConfig\(providerKey/);
  assert.match(actionsSource, /config: connectConfig\.config/);
  assert.doesNotMatch(actionsSource, /baseUrl.*input\./);
});

test("panel renders McLeod environment and tenant fields only for McLeod", () => {
  assert.match(panelSource, /providerKey === "mcleod-track-and-trace"/);
  assert.match(panelSource, /Sandbox \(demo data\)/);
  assert.match(panelSource, /Production/);
  assert.match(panelSource, /environment: mcleodEnvironment/);
  assert.match(panelSource, /tenantId: mcleodTenantId/);
});

test("reconnect path persists updated integration config", () => {
  const fnStart = dataSource.indexOf("connectIntegrationWithApiToken");
  const fnBody = dataSource.slice(fnStart, fnStart + 14000);
  assert.match(fnBody, /config: serializeJsonColumn\(input\.config\)/);
});
