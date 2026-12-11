import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  DESTRUCTIVE_USER_ACTIONS,
  isAdminFeedbackStatus,
  isAdminSupportStatus,
  isAdminUserStatus,
  resolveUserStatusTransition,
} from "../src/admin/policy.ts";

// --- User status model -------------------------------------------------------

test("user status validator accepts only the four account states", () => {
  for (const s of ["ACTIVE", "SUSPENDED", "BLOCKED", "REMOVED"]) {
    assert.ok(isAdminUserStatus(s), s);
  }
  for (const bad of ["active", "PENDING", "", null, undefined, 1, {}]) {
    assert.ok(!isAdminUserStatus(bad), String(bad));
  }
});

test("suspend/unsuspend and block/unblock are reversible transitions", () => {
  assert.equal(resolveUserStatusTransition("ACTIVE", "SUSPEND"), "SUSPENDED");
  assert.equal(resolveUserStatusTransition("SUSPENDED", "UNSUSPEND"), "ACTIVE");
  assert.equal(resolveUserStatusTransition("ACTIVE", "BLOCK"), "BLOCKED");
  assert.equal(resolveUserStatusTransition("BLOCKED", "UNBLOCK"), "ACTIVE");
});

test("restricted states can escalate but not silently deactivate", () => {
  assert.equal(resolveUserStatusTransition("SUSPENDED", "BLOCK"), "BLOCKED");
  assert.equal(resolveUserStatusTransition("BLOCKED", "REMOVE"), "REMOVED");
  assert.equal(resolveUserStatusTransition("SUSPENDED", "REMOVE"), "REMOVED");
});

test("REMOVED is terminal — no transition out of it", () => {
  for (const action of [
    "SUSPEND",
    "UNSUSPEND",
    "BLOCK",
    "UNBLOCK",
    "REMOVE",
  ]) {
    assert.equal(resolveUserStatusTransition("REMOVED", action), null, action);
  }
});

test("illegal transitions are rejected", () => {
  assert.equal(resolveUserStatusTransition("ACTIVE", "UNSUSPEND"), null);
  assert.equal(resolveUserStatusTransition("ACTIVE", "UNBLOCK"), null);
  assert.equal(resolveUserStatusTransition("BLOCKED", "UNSUSPEND"), null);
  assert.equal(resolveUserStatusTransition("SUSPENDED", "UNBLOCK"), null);
});

test("destructive actions requiring confirmation are suspend/block/remove", () => {
  assert.ok(DESTRUCTIVE_USER_ACTIONS.has("SUSPEND"));
  assert.ok(DESTRUCTIVE_USER_ACTIONS.has("BLOCK"));
  assert.ok(DESTRUCTIVE_USER_ACTIONS.has("REMOVE"));
  assert.ok(!DESTRUCTIVE_USER_ACTIONS.has("UNSUSPEND"));
  assert.ok(!DESTRUCTIVE_USER_ACTIONS.has("UNBLOCK"));
});

// --- Inbox status validators -------------------------------------------------

test("support statuses reuse the existing SupportStatus enum values", () => {
  for (const s of [
    "OPEN",
    "IN_PROGRESS",
    "WAITING_FOR_CUSTOMER",
    "RESOLVED",
    "CLOSED",
  ]) {
    assert.ok(isAdminSupportStatus(s), s);
  }
  assert.ok(!isAdminSupportStatus("NEW"));
  assert.ok(!isAdminSupportStatus("DONE"));
});

test("feedback statuses are NEW/RESPONDED/ARCHIVED", () => {
  for (const s of ["NEW", "RESPONDED", "ARCHIVED"]) {
    assert.ok(isAdminFeedbackStatus(s), s);
  }
  assert.ok(!isAdminFeedbackStatus("OPEN"));
  assert.ok(!isAdminFeedbackStatus("RESOLVED"));
});

// --- Server-side enforcement (source-level regression checks) -----------------

const actionsSource = readFileSync("app/admin/admin-actions.ts", "utf8");
const proxySource = readFileSync("proxy.ts", "utf8");
const authSource = readFileSync("auth.ts", "utf8");
const contractSource = readFileSync("src/prisma/contract.prisma", "utf8");

test("every admin server action resolves staff access before mutating", () => {
  const actionFns = actionsSource.match(/export async function \w+Action/g) ?? [];
  assert.ok(actionFns.length >= 5, "expected the admin action set");
  // requireStaffActor is the single guard — every action must await it.
  const bodies = actionsSource.split("export async function").slice(1);
  for (const body of bodies) {
    assert.ok(
      body.includes("await requireStaffActor()"),
      `action missing staff guard: ${body.slice(0, 60)}`,
    );
  }
  assert.ok(actionsSource.includes("resolveTruxeraStaffAccess"));
});

test("user-status action refuses staff targets and self-modification", () => {
  assert.ok(actionsSource.includes("isTruxeraStaffEmail"));
  const dataSource = readFileSync("src/prisma/admin-data.ts", "utf8");
  assert.ok(dataSource.includes("targetUserId === staff.userId"));
  assert.ok(dataSource.includes("TRUXERA staff accounts cannot be modified"));
});

test("proxy enforces restricted account status server-side", () => {
  assert.ok(proxySource.includes("SUSPENDED"));
  assert.ok(proxySource.includes("BLOCKED"));
  assert.ok(proxySource.includes("REMOVED"));
  assert.ok(proxySource.includes("/account/suspended"));
});

test("session callback re-reads account status from the database", () => {
  assert.ok(authSource.includes("getUserStatusForAuth"));
  assert.ok(authSource.includes("session.user.status"));
});

test("schema models user status, feedback response, and audit events", () => {
  assert.ok(contractSource.includes("enum UserStatus"));
  assert.ok(contractSource.includes("status    UserStatus"));
  assert.ok(contractSource.includes("model AdminAuditEvent"));
  assert.ok(contractSource.includes("respondedByUserId"));
  assert.ok(contractSource.includes("enum FeedbackStatus"));
});
