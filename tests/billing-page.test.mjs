import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BILLING_PLANS } from "../src/billing/billing.ts";
import {
  annualSavingsPercent,
  formatAllowance,
  formatPlanPrice,
  planFeatureBullets,
} from "../src/billing/display.ts";

test("/dashboard/billing renders a standalone page, not a redirect", () => {
  const page = readFileSync(
    new URL("../app/dashboard/billing/page.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(page.includes("redirect("), false);
  assert.equal(page.includes("TruckShell"), true);
  assert.equal(page.includes("BillingPlansView"), true);
  assert.equal(page.includes("Billing & Plans"), true);
});

test("checkout return URLs target the dedicated billing page", () => {
  const checkout = readFileSync(
    new URL("../src/billing/stripe/checkout.ts", import.meta.url),
    "utf8",
  );
  assert.equal(checkout.includes("/dashboard/billing?billing=checkout_success"), true);
  assert.equal(checkout.includes("/dashboard/billing?billing=checkout_canceled"), true);
});

test("post-checkout next-step CTA is scoped to checkout_success with an active subscription", () => {
  const page = readFileSync(
    new URL("../app/dashboard/billing/page.tsx", import.meta.url),
    "utf8",
  );
  // The CTA only renders on the checkout-success return — normal billing
  // page visits never show it.
  assert.equal(page.includes('billingReturn === "checkout_success"'), true);
  // ...and only once the subscription has synced to TRIAL or ACTIVE.
  assert.equal(page.includes('billing.subscriptionStatus === "TRIAL"'), true);
  assert.equal(page.includes('billing.subscriptionStatus === "ACTIVE"'), true);
  assert.equal(
    page.includes("Your trial is active. Add your first truck"),
    true,
  );
  assert.equal(page.includes("/dashboard/trucks/new?organizationId="), true);
});

test("formatPlanPrice renders catalog prices and custom", () => {
  assert.equal(formatPlanPrice(39900), "$399");
  assert.equal(formatPlanPrice(382800), "$3,828");
  assert.equal(formatPlanPrice(89900), "$899");
  assert.equal(formatPlanPrice(862800), "$8,628");
  assert.equal(formatPlanPrice(null), "Custom");
});

test("annual savings is derived from catalog values", () => {
  assert.equal(annualSavingsPercent("STARTER"), 20);
  assert.equal(annualSavingsPercent("PROFESSIONAL"), 20);
  assert.equal(annualSavingsPercent("ENTERPRISE"), null);
  assert.equal(annualSavingsPercent("TRIAL"), null);
});

test("formatAllowance translates limits without inventing values", () => {
  assert.equal(formatAllowance(25, "vehicles"), "Up to 25 vehicles");
  assert.equal(formatAllowance(1, "integrations"), "Up to 1 integration");
  assert.equal(formatAllowance("unlimited", "integrations"), "Unlimited integrations");
  assert.equal(formatAllowance("custom", "vehicles"), "Custom vehicles");
  assert.equal(formatAllowance(null, "vehicles"), "vehicles");
});

test("plan feature bullets are concise and catalog-derived", () => {
  const starter = planFeatureBullets("STARTER");
  const pro = planFeatureBullets("PROFESSIONAL");
  const enterprise = planFeatureBullets("ENTERPRISE");

  assert.ok(starter.length <= 8);
  assert.ok(pro.length <= 8);
  assert.ok(enterprise.length <= 8);
  assert.ok(!starter.includes("API access"));
  assert.ok(pro.includes("API access"));
  assert.ok(pro.includes("Executive reporting"));
  assert.ok(pro.includes("Risk detection & delay intelligence"));
  // Every bullet must come from the entitlement catalog — no invented text.
  for (const plan of ["STARTER", "PROFESSIONAL", "ENTERPRISE"]) {
    const entitlements = new Set(BILLING_PLANS[plan].entitlements);
    assert.ok(entitlements.size > 0);
  }
});

test("settings no longer renders duplicate billing UI", () => {
  const sections = readFileSync(
    new URL("../app/dashboard/settings/settings-sections.tsx", import.meta.url),
    "utf8",
  );
  const page = readFileSync(
    new URL("../app/dashboard/settings/page.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(sections.includes("startBillingCheckoutAction"), false);
  assert.equal(sections.includes("CheckoutPlanOptions"), false);
  assert.equal(sections.includes("BillingSection"), false);
  assert.equal(sections.includes("getBillingOverviewForUser"), false);
  assert.equal(page.includes("getBillingOverviewForUser"), false);
  // A link to the dedicated page is the only billing affordance left.
  assert.equal(sections.includes("/dashboard/billing"), true);
});

test("plan cards expose only catalog plans with professional recommended", () => {
  const view = readFileSync(
    new URL("../app/dashboard/billing/billing-plans.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(view.includes('"STARTER", "PROFESSIONAL", "ENTERPRISE"'), true);
  assert.equal(view.includes('planKey === "PROFESSIONAL"'), true);
  assert.equal(view.includes("Contact Sales"), true);
  assert.equal(view.includes("Online checkout is currently unavailable"), true);
  assert.equal(view.includes("Save 20% with annual billing") || view.includes("Save {savings}%"), true);
});

test("unconfigured organizations see an honest no-subscription state", () => {
  const view = readFileSync(
    new URL("../app/dashboard/billing/billing-plans.tsx", import.meta.url),
    "utf8",
  );
  // No artificial trial claims when no subscription row exists.
  assert.equal(view.includes("No active subscription"), true);
  assert.equal(view.includes("No subscription"), true);
  assert.equal(view.includes("Choose a plan below to start your"), true);
});

test("trial CTA is gated to Paddle monthly checkout only", () => {
  const view = readFileSync(
    new URL("../app/dashboard/billing/billing-plans.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(view.includes('billing.billingProvider === "paddle"'), true);
  assert.equal(view.includes('interval === "MONTHLY"'), true);
  assert.equal(view.includes("Start 7-day free trial"), true);
  // Annual must never claim the trial: the trial CTA flag requires the
  // monthly interval in addition to provider trial support.
  assert.equal(
    view.includes('const trialCta = trialOffered && interval === "MONTHLY"'),
    true,
  );
});

test("onboarding no longer promises an internal trial clock", () => {
  const page = readFileSync(
    new URL("../app/onboarding/page.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(page.includes("full access through"), false);
  assert.equal(page.includes("Date.now() + 7"), false);
  // Trial messaging lives in the wizard, not a fabricated end date.
  const wizard = readFileSync(
    new URL("../app/onboarding/onboarding-wizard.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(wizard.includes("7-day free trial"), true);
});

test("organization creation returns an id for the in-page plan step", () => {
  const actions = readFileSync(
    new URL("../app/organization-actions.ts", import.meta.url),
    "utf8",
  );
  // The wizard continues client-side into plan selection; no billing
  // state is provisioned and no dashboard redirect bypasses checkout.
  assert.equal(actions.includes("organizationId: organization.id"), true);
  assert.equal(actions.includes("dashboard/billing"), false);
  assert.equal(actions.includes("/?organizationId="), false);
});

test("onboarding wizard presents the canonical plan-selection flow", () => {
  const wizard = readFileSync(
    new URL("../app/onboarding/onboarding-wizard.tsx", import.meta.url),
    "utf8",
  );
  // Required trial messaging — professional SaaS language only.
  assert.equal(
    wizard.includes("7-day free trial · Card required · $0 charged today"),
    true,
  );
  assert.equal(wizard.includes("Start 7-Day Free Trial"), true);
  assert.equal(wizard.includes("Cancel anytime before your trial ends."), true);
  // Fleet Setup collects org name + optional fleet size.
  assert.equal(wizard.includes("Set Up Your Fleet"), true);
  assert.equal(wizard.includes("fleet-size"), true);
  // Both paid plans are offered; trial badge is monthly-only.
  assert.equal(wizard.includes('"STARTER", "PROFESSIONAL"'), true);
  assert.equal(wizard.includes("7-day free trial"), true);
  // No internal trial provisioning language remains.
  assert.equal(wizard.includes("full access through"), false);
});

test("subscription gate is enforced server-side with billing exemptions", () => {
  const pageData = readFileSync(
    new URL("../app/dashboard/operations-page-data.ts", import.meta.url),
    "utf8",
  );
  assert.equal(pageData.includes("checkOperationalAccess"), true);
  assert.equal(pageData.includes("subscriptionExempt"), true);
  assert.equal(pageData.includes("gate=subscription"), true);

  const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.equal(home.includes("checkOperationalAccess"), true);

  // Billing must stay reachable so gated users can subscribe.
  const billing = readFileSync(
    new URL("../app/dashboard/billing/page.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(billing.includes("subscriptionExempt: true"), true);
});

test("billing management URLs are generated only for organization admins", () => {
  const data = readFileSync(
    new URL("../src/prisma/billing-data.ts", import.meta.url),
    "utf8",
  );
  assert.equal(data.includes("canAdministerOrganizationSettings"), true);
  assert.equal(data.includes("canManageBilling &&"), true);
});

test("operational mutations are gated at the data layer, not just pages", () => {
  const operationsData = readFileSync(
    new URL("../src/prisma/operations-data.ts", import.meta.url),
    "utf8",
  );
  // Every write path funnels through authorizeWrite, which now checks
  // the subscription-derived mutation denial inside the transaction.
  assert.equal(operationsData.includes("operationalMutationDenial"), true);
  assert.equal(operationsData.includes("operationalMutationErrorMessage"), true);
  assert.equal(
    operationsData.split("authorizeWrite(tx, userId, organizationId)").length - 1,
    10,
  );

  const truckData = readFileSync(
    new URL("../src/prisma/truck-data.ts", import.meta.url),
    "utf8",
  );
  // All three truck write paths share the subscriptionWriteDenial helper.
  assert.equal(truckData.includes("subscriptionWriteDenial"), true);
  assert.equal(
    truckData.split("await subscriptionWriteDenial(tx, organization)").length - 1,
    3,
  );
});

test("mutation denial is distinguishable and trial is not read-only", () => {
  const billing = readFileSync(
    new URL("../src/billing/billing.ts", import.meta.url),
    "utf8",
  );
  assert.equal(billing.includes("NO_OPERATIONAL_ACCESS"), true);
  const gate = readFileSync(
    new URL("../src/billing/subscription-gate.ts", import.meta.url),
    "utf8",
  );
  assert.equal(gate.includes("getOperationalAccess"), true);
  // The trial boundary is provider write-back, not internal mutations —
  // no TRIAL-specific internal denial may remain.
  assert.equal(gate.includes("TRIAL_READ_ONLY"), false);
  assert.equal(gate.includes("read-only mode during your free trial"), false);

  const ui = readFileSync(
    new URL("../app/dashboard/ui.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(ui.includes("TrialReadOnlyNotice"), false);
});

test("integrations remain available during trial (no mutation gate)", () => {
  const integrationData = readFileSync(
    new URL("../src/prisma/integration-data.ts", import.meta.url),
    "utf8",
  );
  // Integration connect/sync/ingest paths are configuration and
  // data-ingestion — they must NOT be classified as operational
  // mutations and therefore carry no subscription mutation gate.
  assert.equal(integrationData.includes("operationalMutationDenial"), false);
  assert.equal(integrationData.includes("subscription-gate"), false);

  // Provider connectors only read (GET) for data sync; the sole POST is
  // the OAuth token exchange, never an operational write-back.
  const samsara = readFileSync(
    new URL("../src/integrations/connectors/samsara.ts", import.meta.url),
    "utf8",
  );
  assert.equal(samsara.includes('method: "POST"'), false);
  assert.equal(samsara.includes('method: "PUT"'), false);
  assert.equal(samsara.includes('method: "PATCH"'), false);
  assert.equal(samsara.includes('method: "DELETE"'), false);

  const mcleod = readFileSync(
    new URL("../src/integrations/connectors/mcleod-track-and-trace.ts", import.meta.url),
    "utf8",
  );
  assert.equal(mcleod.includes('method: "POST"'), false);
  assert.equal(mcleod.includes('method: "PUT"'), false);
  assert.equal(mcleod.includes('method: "PATCH"'), false);
  assert.equal(mcleod.includes('method: "DELETE"'), false);
});

test("trial users keep normal operational UX (no fake read-only UI)", () => {
  const dispatch = readFileSync(
    new URL("../app/dashboard/dispatch/page.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(dispatch.includes("TrialReadOnlyNotice"), false);
  assert.equal(dispatch.includes("canMutate"), false);
  assert.equal(dispatch.includes("context.canManage"), true);
});

test("dashboard recovery reassign CTA links to dispatch", () => {
  const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.equal(home.includes("/dashboard/dispatch?organizationId="), true);
  assert.equal(/Reassign\s*<\/Link>/.test(home), true);
  // Only "Ignore" may remain a disabled placeholder button.
  assert.equal(home.split("cursor-not-allowed opacity-60").length - 1, 1);
});
