import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  isUnread,
  markNotificationRead,
} from "../app/dashboard/notifications/read-state.ts";

test("trial-ending notification uses subscription.updatedAt, not future trialEndAt", () => {
  const source = readFileSync(
    new URL("../src/notifications/notifications.ts", import.meta.url),
    "utf8",
  );
  const trialBlock = source.slice(
    source.indexOf('id: "system:trial-ending"'),
  );
  // trialEndAt is always in the future while this notification exists, so
  // using it as updatedAt leaves the client-side read marker permanently
  // older than updatedAt — the notification could never be marked read.
  assert.equal(
    trialBlock.includes("updatedAt: subscription.updatedAt.toISOString()"),
    true,
  );
  assert.equal(
    trialBlock.includes("updatedAt: subscription.trialEndAt.toISOString()"),
    false,
  );
});

test("markNotificationRead makes a past-dated notification read", () => {
  const notification = {
    id: "n1",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const readMap = markNotificationRead({}, notification);
  assert.equal(isUnread(readMap, notification), false);
});

test("isUnread stays true when updatedAt is in the future", () => {
  // Documents the mechanism behind the trial-ending bug: a future
  // updatedAt can never be older than the read timestamp.
  const notification = {
    id: "n2",
    updatedAt: "2999-01-01T00:00:00.000Z",
  };
  const readMap = markNotificationRead({}, notification);
  assert.equal(isUnread(readMap, notification), true);
});
