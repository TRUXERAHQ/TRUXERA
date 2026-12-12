import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const navSource = readFileSync("app/dashboard/dashboard-nav.tsx", "utf8");
const shellSource = readFileSync(
  "app/dashboard/trucks/truck-shell.tsx",
  "utf8",
);
const adminListSource = readFileSync(
  "app/admin/integrations/page.tsx",
  "utf8",
);

test("TruckShell resolves staff status server-side via the staff boundary", () => {
  assert.ok(
    shellSource.includes("resolveTruxeraStaffAccess"),
    "TruckShell must use the existing staff boundary, not org roles",
  );
  assert.ok(
    shellSource.includes("isTruxeraStaff={isTruxeraStaff}"),
    "TruckShell must pass the staff flag to DashboardNav",
  );
  // Must NOT derive staff-ness from organization roles.
  for (const forbidden of [
    "membership.role",
    "OWNER",
    "canAdminister",
    "canReadIntegrations",
  ]) {
    assert.equal(
      shellSource.includes(forbidden),
      false,
      `TruckShell must not use ${forbidden} for staff visibility`,
    );
  }
});

test("DashboardNav gates the Admin node behind isTruxeraStaff", () => {
  const adminIndex = navSource.indexOf('id: "admin"');
  assert.ok(adminIndex !== -1, "Admin nav node must exist");
  // The node must be inside the isTruxeraStaff conditional spread.
  const conditionalIndex = navSource.indexOf("isTruxeraStaff");
  const spreadIndex = navSource.indexOf("...(isTruxeraStaff");
  assert.ok(spreadIndex !== -1, "Admin node must be conditionally spread");
  assert.ok(
    conditionalIndex < adminIndex && spreadIndex < adminIndex,
    "staff flag must gate the Admin node",
  );
  assert.ok(
    navSource.includes('label: "Admin"'),
    "Admin dropdown label must be 'Admin'",
  );
  assert.ok(
    navSource.includes('label: "Integrations"'),
    "Admin must contain an Integrations child",
  );
  assert.ok(
    navSource.includes('href: "/admin/integrations"'),
    "Integrations child must link to /admin/integrations",
  );
});

test("Admin nav link carries no org query and no sensitive data", () => {
  // The admin href is a bare internal path — org-scoped query params must
  // not leak into the staff surface URL.
  assert.ok(
    navSource.includes('href: "/admin/integrations"'),
    "admin link must be the bare internal path",
  );
  assert.equal(
    navSource.includes('href: href("/admin'),
    false,
    "admin link must not be wrapped in the orgQuery helper",
  );
  for (const forbidden of [
    "accessToken",
    "refreshToken",
    "ciphertext",
    "webhookToken",
    "clientSecret",
    "TRUXERA_STAFF_EMAILS",
  ]) {
    assert.equal(
      navSource.includes(forbidden),
      false,
      `nav must not expose ${forbidden}`,
    );
  }
});

test("mobile drawer derives Admin visibility from the same gated nodes", () => {
  // drawerNodes is built from `nodes`, so the conditional spread automatically
  // controls mobile visibility — assert the derivation exists and the admin
  // id is not force-included in the primary strip.
  assert.ok(
    navSource.includes("const drawerNodes: NavNode[] = nodes.flatMap"),
    "mobile drawer must derive from the gated nodes array",
  );
  const primaryBlock = navSource.slice(
    navSource.indexOf("PRIMARY_NAV_IDS"),
    navSource.indexOf("];", navSource.indexOf("PRIMARY_NAV_IDS")),
  );
  assert.equal(
    primaryBlock.includes('"admin"'),
    false,
    "admin must not appear in the mobile primary strip",
  );
  assert.ok(
    /node\.id === "admin"\s*\?\s*\[\.\.\.mobileAdminChildren, \.\.\.node\.children\]/.test(
      navSource,
    ),
    "mobile Admin accordion must add mobile-only staff children",
  );
  for (const [label, href, icon] of [
    ["Support", "/admin/support", "support"],
    ["Feedback", "/admin/feedback", "message"],
  ]) {
    assert.ok(
      navSource.includes(`label: "${label}"`) &&
        navSource.includes(`href: "${href}"`) &&
        navSource.includes(`icon: "${icon}"`),
      `mobile Admin must include the existing ${label} destination`,
    );
  }
});

test("server-side staff guard on /admin routes remains intact", () => {
  const guardIndex = adminListSource.indexOf("requireTruxeraStaff()");
  const dataIndex = adminListSource.indexOf("listIntegrationsForStaff(");
  assert.ok(guardIndex !== -1 && guardIndex < dataIndex);
});
