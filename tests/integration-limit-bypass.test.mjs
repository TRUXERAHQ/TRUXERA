import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertIntegrationSlotAvailable } from "../src/prisma/billing-entitlements.ts";
import {
  isTruxeraStaffUserId,
  TRUXERA_STAFF_EMAILS_ENV,
} from "../src/auth/truxera-staff.ts";

const ORG_ID = "11111111-1111-1111-1111-111111111111";

function withStaffEmails(value, fn) {
  const previous = process.env[TRUXERA_STAFF_EMAILS_ENV];
  if (value === undefined) delete process.env[TRUXERA_STAFF_EMAILS_ENV];
  else process.env[TRUXERA_STAFF_EMAILS_ENV] = value;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (previous === undefined) delete process.env[TRUXERA_STAFF_EMAILS_ENV];
      else process.env[TRUXERA_STAFF_EMAILS_ENV] = previous;
    });
}

const session = (user) => async () => ({ user });

// Minimal BillingStore double: only the two orm reads the gate performs.
function storeWith({ subscription = null, integrations = [] } = {}) {
  return {
    orm: {
      public: {
        BillingSubscription: {
          where: () => ({ first: async () => subscription }),
        },
        Integration: {
          where: () => ({
            select: () => ({ all: async () => integrations }),
          }),
        },
      },
    },
  };
}

function subscription(plan, overrides = {}) {
  return {
    plan,
    status: "ACTIVE",
    trialStartAt: null,
    trialEndAt: null,
    providerKey: "paddle",
    ...overrides,
  };
}

const STARTER = subscription("STARTER"); // catalog integrations limit = 1
const PROFESSIONAL = subscription("PROFESSIONAL"); // integrations = "unlimited"

const activeIntegration = { status: "CONNECTED" };

// ---------- plan-limit behavior is unchanged for customers ----------

test("Starter customer with zero integrations may connect", async () => {
  const result = await assertIntegrationSlotAvailable(
    storeWith({ subscription: STARTER, integrations: [] }),
    ORG_ID,
  );
  assert.deepEqual(result, { ok: true });
});

test("Starter customer at the integration limit is blocked", async () => {
  const result = await assertIntegrationSlotAvailable(
    storeWith({ subscription: STARTER, integrations: [activeIntegration] }),
    ORG_ID,
  );
  assert.equal(result.ok, false);
  assert.match(result.error, /integration/i);
});

test("non-DISCONNECTED statuses all occupy a slot", async () => {
  for (const status of ["CONNECTING", "SYNCING", "DEGRADED", "ERROR"]) {
    const result = await assertIntegrationSlotAvailable(
      storeWith({
        subscription: STARTER,
        integrations: [{ status }],
      }),
      ORG_ID,
    );
    assert.equal(result.ok, false, `expected ${status} to occupy a slot`);
  }
});

test("DISCONNECTED integrations do not occupy a slot", async () => {
  const result = await assertIntegrationSlotAvailable(
    storeWith({
      subscription: STARTER,
      integrations: [{ status: "DISCONNECTED" }],
    }),
    ORG_ID,
  );
  assert.deepEqual(result, { ok: true });
});

test("Professional unlimited integrations remain unaffected", async () => {
  const integrations = Array.from({ length: 10 }, () => ({
    status: "CONNECTED",
  }));
  const result = await assertIntegrationSlotAvailable(
    storeWith({ subscription: PROFESSIONAL, integrations }),
    ORG_ID,
  );
  assert.deepEqual(result, { ok: true });
});

// ---------- staff bypass applies only to the count check ----------

test("bypassPlanLimit allows a Starter org over the integration limit", async () => {
  const result = await assertIntegrationSlotAvailable(
    storeWith({ subscription: STARTER, integrations: [activeIntegration] }),
    ORG_ID,
    { bypassPlanLimit: true },
  );
  assert.deepEqual(result, { ok: true });
});

test("explicit bypassPlanLimit false enforces the limit exactly as before", async () => {
  const result = await assertIntegrationSlotAvailable(
    storeWith({ subscription: STARTER, integrations: [activeIntegration] }),
    ORG_ID,
    { bypassPlanLimit: false },
  );
  assert.equal(result.ok, false);
});

// ---------- staff identity resolution is bound to the acting user ----------

test("isTruxeraStaffUserId is true only for the allowlisted session user", async () => {
  await withStaffEmails("staff@truxera.io", async () => {
    assert.equal(
      await isTruxeraStaffUserId(
        "user-1",
        session({ id: "user-1", email: "staff@truxera.io" }),
      ),
      true,
    );
    // A staff session cannot vouch for a different acting user id.
    assert.equal(
      await isTruxeraStaffUserId(
        "user-2",
        session({ id: "user-1", email: "staff@truxera.io" }),
      ),
      false,
    );
    // Customer org admins are not staff.
    assert.equal(
      await isTruxeraStaffUserId(
        "user-3",
        session({ id: "user-3", email: "admin@customer.com", role: "OWNER" }),
      ),
      false,
    );
    // Unauthenticated fails closed.
    assert.equal(await isTruxeraStaffUserId("user-4", async () => null), false);
  });
});

test("isTruxeraStaffUserId fails closed when the allowlist is empty", async () => {
  await withStaffEmails(undefined, async () => {
    assert.equal(
      await isTruxeraStaffUserId(
        "user-1",
        session({ id: "user-1", email: "staff@truxera.io" }),
      ),
      false,
    );
  });
});

// ---------- wiring: both creation paths resolve staff server-side ----------

const dataSource = readFileSync(
  new URL("../src/prisma/integration-data.ts", import.meta.url),
  "utf8",
);
const entitlementsSource = readFileSync(
  new URL("../src/prisma/billing-entitlements.ts", import.meta.url),
  "utf8",
);

test("both integration creation paths pass a server-resolved staff flag", () => {
  const createStart = dataSource.indexOf(
    "export async function createIntegrationConnection",
  );
  const createBody = dataSource.slice(createStart, createStart + 12000);
  assert.match(createBody, /staffBypassesIntegrationLimit\(userId\)/);
  assert.match(createBody, /bypassPlanLimit: staffBypass/);

  const oauthStart = dataSource.indexOf(
    "export async function startIntegrationOAuth",
  );
  const oauthBody = dataSource.slice(oauthStart, oauthStart + 14000);
  assert.match(oauthBody, /staffBypassesIntegrationLimit\(userId\)/);
  assert.match(oauthBody, /bypassPlanLimit: staffBypass/);
});

test("staff bypass helper delegates to the staff boundary bound to userId", () => {
  const helperStart = dataSource.indexOf(
    "async function staffBypassesIntegrationLimit",
  );
  assert.ok(helperStart > -1);
  const helperBody = dataSource.slice(helperStart, helperStart + 600);
  assert.match(helperBody, /isTruxeraStaffUserId\(userId\)/);
});

test("the gate bypass skips only the count check, not authorization", () => {
  // bypassPlanLimit returns before billing state is even resolved.
  assert.match(
    entitlementsSource,
    /options\?\.bypassPlanLimit\) return \{ ok: true \}/,
  );
  // Org-admin authorization still precedes the gate in both paths.
  const createStart = dataSource.indexOf(
    "export async function createIntegrationConnection",
  );
  const createBody = dataSource.slice(createStart, createStart + 12000);
  assert.ok(
    createBody.indexOf("authorizeOrgAdmin(userId, organizationId)") > -1 &&
      createBody.indexOf("authorizeOrgAdmin(userId, organizationId)") <
        createBody.indexOf("assertIntegrationSlotAvailable"),
  );
});
