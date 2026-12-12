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
  assert.ok(
    navSource.includes('href: "/admin/users"'),
    "Users child must link to /admin/users",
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

test("Admin Support and Feedback are shared by desktop and mobile navigation", () => {
  const adminIndex = navSource.indexOf('id: "admin"');
  const adminEnd = navSource.indexOf("} satisfies NavNode", adminIndex);
  const adminNode = navSource.slice(adminIndex, adminEnd);
  for (const [label, href, icon] of [
    ["Support", "/admin/support", "support"],
    ["Feedback", "/admin/feedback", "message"],
  ]) {
    assert.ok(
      adminNode.includes(`label: "${label}"`) &&
        adminNode.includes(`href: "${href}"`) &&
        adminNode.includes(`icon: "${icon}"`),
      `staff Admin node must include ${label} with its existing destination and icon`,
    );
  }

  // Help retains its separate dashboard destinations.
  assert.ok(
    navSource.includes('href: href("/dashboard/support")') &&
      navSource.includes('href: href("/dashboard/feedback")'),
    "Help must retain Support and Feedback",
  );

  // Both desktop and mobile render the shared Admin children.
  const desktopNav = navSource.slice(
    navSource.indexOf("{/* Desktop nav */}"),
    navSource.indexOf("{/* Mobile drawer backdrop"),
  );
  assert.ok(
    desktopNav.includes("node.children.map((child) => {"),
    "desktop dropdown must render the shared node children",
  );
  assert.ok(
    navSource.includes("const drawerNodes: NavNode[] = nodes.flatMap"),
    "mobile drawer must derive from the gated nodes array",
  );
  assert.ok(
    navSource.includes("const filteredChildren = node.children.filter("),
    "mobile accordion must render the shared node children",
  );
  assert.equal(
    navSource.includes("mobileAdminChildren"),
    false,
    "Admin children must not be duplicated in a mobile-only list",
  );

  // The admin id is not force-included in the primary strip.
  const primaryBlock = navSource.slice(
    navSource.indexOf("PRIMARY_NAV_IDS"),
    navSource.indexOf("];", navSource.indexOf("PRIMARY_NAV_IDS")),
  );
  assert.equal(
    primaryBlock.includes('"admin"'),
    false,
    "admin must not appear in the mobile primary strip",
  );
});

test("server-side staff guard on /admin routes remains intact", () => {
  const guardIndex = adminListSource.indexOf("requireTruxeraStaff()");
  const dataIndex = adminListSource.indexOf("listIntegrationsForStaff(");
  assert.ok(guardIndex !== -1 && guardIndex < dataIndex);
});
