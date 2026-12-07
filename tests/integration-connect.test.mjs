import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  credentialHint,
  parseIntegrationCredentialInput,
} from "../src/integrations/auth.ts";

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
