import assert from "node:assert/strict";
import test from "node:test";
import {
  isTruxeraStaffEmail,
  parseTruxeraStaffEmails,
  resolveTruxeraStaffAccess,
  TRUXERA_STAFF_EMAILS_ENV,
} from "../src/auth/truxera-staff.ts";

const ENV_KEY = TRUXERA_STAFF_EMAILS_ENV;

function withStaffEmails(value, fn) {
  const previous = process.env[ENV_KEY];
  if (value === undefined) delete process.env[ENV_KEY];
  else process.env[ENV_KEY] = value;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (previous === undefined) delete process.env[ENV_KEY];
      else process.env[ENV_KEY] = previous;
    });
}

const session = (user) => async () => ({ user });

test("parseTruxeraStaffEmails normalizes, trims, and dedupes", () => {
  assert.deepEqual(
    parseTruxeraStaffEmails("  Admin@Example.com ,ops@truxera.io,,ADMIN@example.com "),
    ["admin@example.com", "ops@truxera.io"],
  );
  assert.deepEqual(parseTruxeraStaffEmails(""), []);
  assert.deepEqual(parseTruxeraStaffEmails(undefined), []);
  assert.deepEqual(parseTruxeraStaffEmails(null), []);
});

test("isTruxeraStaffEmail matches exactly after normalization", () => {
  const allowlist = ["admin@example.com"];
  assert.equal(isTruxeraStaffEmail("admin@example.com", allowlist), true);
  assert.equal(isTruxeraStaffEmail("  ADMIN@Example.COM ", allowlist), true);
  assert.equal(isTruxeraStaffEmail("other@example.com", allowlist), false);
  // Substring/prefix tricks must not match.
  assert.equal(isTruxeraStaffEmail("admin@example.com.evil.io", allowlist), false);
  assert.equal(isTruxeraStaffEmail("xadmin@example.com", allowlist), false);
  assert.equal(isTruxeraStaffEmail("", allowlist), false);
  assert.equal(isTruxeraStaffEmail(null, allowlist), false);
  assert.equal(isTruxeraStaffEmail(undefined, allowlist), false);
});

test("allowlisted authenticated user resolves as staff", async () => {
  await withStaffEmails("staff@truxera.io, second@truxera.io", async () => {
    const access = await resolveTruxeraStaffAccess(
      session({ id: "user-1", email: "STAFF@truxera.io" }),
    );
    assert.deepEqual(access, {
      ok: true,
      staff: { userId: "user-1", email: "STAFF@truxera.io" },
    });
  });
});

test("authenticated non-allowlisted user is denied", async () => {
  await withStaffEmails("staff@truxera.io", async () => {
    const access = await resolveTruxeraStaffAccess(
      session({ id: "user-2", email: "customer@example.com" }),
    );
    assert.deepEqual(access, { ok: false, reason: "not_staff" });
  });
});

test("case and whitespace differences still match", async () => {
  await withStaffEmails("  Staff@Truxera.IO  ,ops@truxera.io", async () => {
    const access = await resolveTruxeraStaffAccess(
      session({ id: "user-3", email: "staff@truxera.io" }),
    );
    assert.equal(access.ok, true);
  });
});

test("unauthenticated sessions are denied before the allowlist check", async () => {
  await withStaffEmails("staff@truxera.io", async () => {
    for (const getSession of [
      async () => null,
      session(null),
      session({ email: "staff@truxera.io" }), // no user id
      session({}), // empty user
      session({ id: "" }), // empty user id
    ]) {
      const access = await resolveTruxeraStaffAccess(getSession);
      assert.deepEqual(access, { ok: false, reason: "unauthenticated" });
    }
  });
});

test("authenticated sessions without a usable email are not staff", async () => {
  await withStaffEmails("staff@truxera.io", async () => {
    for (const getSession of [
      session({ id: "user-4" }), // no email
      session({ id: "user-4", email: 42 }), // non-string email
      session({ id: "user-4", email: "  " }), // blank email
    ]) {
      const access = await resolveTruxeraStaffAccess(getSession);
      assert.deepEqual(access, { ok: false, reason: "not_staff" });
    }
  });
});

test("missing or empty TRUXERA_STAFF_EMAILS fails closed", async () => {
  for (const value of [undefined, "", "   ", ",,,"]) {
    await withStaffEmails(value, async () => {
      const access = await resolveTruxeraStaffAccess(
        session({ id: "user-5", email: "staff@truxera.io" }),
      );
      assert.deepEqual(access, { ok: false, reason: "not_staff" });
    });
  }
});

test("organization roles never imply staff access", async () => {
  // The boundary only inspects session.user.id + session.user.email —
  // membership roles are not an input. Customer OWNER, ADMIN, and VIEWER
  // sessions whose email is not allowlisted are denied exactly like any
  // other user.
  await withStaffEmails("staff@truxera.io", async () => {
    for (const role of ["OWNER", "ADMIN", "VIEWER"]) {
      const customerSession = {
        user: {
          id: `customer-${role.toLowerCase()}`,
          email: "customer@customer-fleet.com",
          role,
        },
      };
      const access = await resolveTruxeraStaffAccess(
        async () => customerSession,
      );
      assert.deepEqual(access, { ok: false, reason: "not_staff" }, role);
    }
  });
});

test("resolved staff payload contains only userId and email", async () => {
  await withStaffEmails("staff@truxera.io", async () => {
    const access = await resolveTruxeraStaffAccess(
      session({
        id: "user-6",
        email: "staff@truxera.io",
        role: "OWNER", // must never leak through or grant access
        accessToken: "secret",
      }),
    );
    assert.equal(access.ok, true);
    assert.deepEqual(Object.keys(access.staff).sort(), ["email", "userId"]);
  });
});
