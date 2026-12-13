import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  ACCOUNT_SUSPENDED_ERROR,
  ACCOUNT_STATUSES,
  isAccountStatus,
  isAccountWritable,
  parseAccountStatusChange,
} from "../src/account/account-status.ts";
import { canAdministerOrganizationSettings } from "../src/settings/organization-settings.ts";

test("account statuses are limited to ACTIVE and SUSPENDED", () => {
  assert.deepEqual([...ACCOUNT_STATUSES].sort(), ["ACTIVE", "SUSPENDED"]);
  assert.equal(isAccountStatus("ACTIVE"), true);
  assert.equal(isAccountStatus("SUSPENDED"), true);
  for (const invalid of [
    "TRIAL",
    "PAST_DUE",
    "CANCELLED",
    "CHURNED",
    "active",
    "",
    null,
    undefined,
    42,
  ]) {
    assert.equal(isAccountStatus(invalid), false, String(invalid));
  }
});

test("suspension requires explicit confirmation", () => {
  assert.equal(
    parseAccountStatusChange({ status: "SUSPENDED" }).ok,
    false,
  );
  assert.equal(
    parseAccountStatusChange({ status: "SUSPENDED", confirm: "yes" }).ok,
    false,
  );
  const confirmed = parseAccountStatusChange({
    status: "SUSPENDED",
    confirm: "SUSPEND",
  });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.target, "SUSPENDED");
});

test("reactivation does not require confirmation", () => {
  const result = parseAccountStatusChange({ status: "ACTIVE" });
  assert.equal(result.ok, true);
  assert.equal(result.target, "ACTIVE");
});

test("invalid status targets are rejected", () => {
  for (const status of ["TRIAL", "CANCELLED", "", null, undefined]) {
    const result = parseAccountStatusChange({ status });
    assert.equal(result.ok, false, String(status));
  }
});

test("writability gate fails closed for non-ACTIVE statuses", () => {
  assert.equal(isAccountWritable("ACTIVE"), true);
  assert.equal(isAccountWritable("SUSPENDED"), false);
  assert.equal(isAccountWritable(undefined), false);
  assert.equal(isAccountWritable(null), false);
});

test("legitimate customer OWNER and ADMIN organization permissions remain", () => {
  assert.equal(canAdministerOrganizationSettings("OWNER"), true);
  assert.equal(canAdministerOrganizationSettings("ADMIN"), true);
  assert.equal(canAdministerOrganizationSettings("DISPATCHER"), false);
  assert.equal(canAdministerOrganizationSettings("DRIVER"), false);
  assert.equal(canAdministerOrganizationSettings("VIEWER"), false);
});

test("Account Status is staff-only in Settings UI", () => {
  const page = readFileSync(
    new URL("../app/dashboard/settings/page.tsx", import.meta.url),
    "utf8",
  );
  const sections = readFileSync(
    new URL("../app/dashboard/settings/settings-sections.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(page.includes("resolveTruxeraStaffAccess"), true);
  assert.equal(page.includes("isTruxeraStaff={staffAccess.ok}"), true);
  assert.equal(sections.includes("{isTruxeraStaff &&"), true);
  assert.equal(sections.includes("<AccountStatusSection"), true);
});

test("account status mutation requires canonical staff authorization", () => {
  const actions = readFileSync(
    new URL("../app/dashboard/settings/actions.ts", import.meta.url),
    "utf8",
  );
  const actionStart = actions.indexOf(
    "export async function updateAccountStatusAction",
  );
  const actionBody = actions.slice(actionStart);
  const resolverIndex = actionBody.indexOf("resolveTruxeraStaffAccess");
  const mutationIndex = actionBody.indexOf("setOrganizationStatusForUser");
  assert.ok(resolverIndex !== -1);
  assert.ok(mutationIndex > resolverIndex);
  assert.equal(actionBody.includes("if (!staffAccess.ok)"), true);
});

test("suspended error message does not delete or threaten data", () => {
  assert.match(ACCOUNT_SUSPENDED_ERROR, /suspended/i);
  assert.doesNotMatch(ACCOUNT_SUSPENDED_ERROR, /delet|remov|purge/i);
});
