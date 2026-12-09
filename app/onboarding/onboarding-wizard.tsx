"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  BILLING_PLANS,
  type BillingInterval,
  type BillingPlanKey,
} from "@/src/billing/billing";
import {
  formatAllowance,
  formatPlanPrice,
  planFeatureBullets,
} from "@/src/billing/display";
import {
  buttonPrimaryClass,
  buttonSecondaryClass,
  inputClass,
  labelClass,
} from "../dashboard/ui";
import { createOrganizationAction } from "../organization-actions";
import type { OrganizationActionState } from "@/src/auth/action-state";
import {
  startBillingCheckoutAction,
  type CheckoutActionState,
} from "../dashboard/settings/billing-actions";

type WizardStep = "setup" | "plan";

const SHORT_VIEWPORT_QUERY = "(max-height: 800px)";

function useShortViewport() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(SHORT_VIEWPORT_QUERY);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(SHORT_VIEWPORT_QUERY).matches,
    () => false,
  );
}

const ONBOARDING_PLANS: BillingPlanKey[] = ["STARTER", "PROFESSIONAL"];

const FLEET_SIZE_OPTIONS = [
  { value: "", label: "Select fleet size (optional)" },
  { value: "1-10", label: "1–10 vehicles" },
  { value: "11-25", label: "11–25 vehicles" },
  { value: "26-50", label: "26–50 vehicles" },
  { value: "51-100", label: "51–100 vehicles" },
  { value: "100+", label: "100+ vehicles" },
] as const;

/** Fleet size only guides the recommended plan — it is never persisted. */
function suggestedPlan(fleetSize: string): BillingPlanKey {
  if (fleetSize === "26-50" || fleetSize === "51-100" || fleetSize === "100+") {
    return "PROFESSIONAL";
  }
  return "STARTER";
}

function ProgressSteps({ current }: { current: WizardStep }) {
  const steps = [
    { key: "setup", label: "Fleet Setup" },
    { key: "plan", label: "Choose Plan" },
    { key: "trial", label: "Start Trial" },
  ] as const;
  const currentIndex = current === "setup" ? 0 : 1;

  return (
    <ol className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3" aria-label="Onboarding progress">
      {steps.map((step, index) => {
        const done = index < currentIndex;
        const active = index === currentIndex;
        return (
          <li key={step.key} className="flex items-center gap-2 sm:gap-3">
            {index > 0 && (
              <span
                aria-hidden="true"
                className={`hidden h-px w-6 sm:block sm:w-10 ${
                  done || active ? "bg-indigo-400" : "bg-slate-200"
                }`}
              />
            )}
            <span className="flex items-center gap-2">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${
                  done
                    ? "bg-emerald-500 text-white"
                    : active
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-400"
                }`}
                aria-hidden="true"
              >
                {done ? "✓" : index + 1}
              </span>
              <span
                className={`text-xs sm:text-sm ${
                  active
                    ? "font-semibold text-slate-900"
                    : done
                      ? "font-medium text-emerald-700"
                      : "font-medium text-slate-400"
                }`}
              >
                {step.label}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function PlanCard({
  planKey,
  interval,
  selected,
  onSelect,
}: {
  planKey: BillingPlanKey;
  interval: BillingInterval;
  selected: boolean;
  onSelect: () => void;
}) {
  const plan = BILLING_PLANS[planKey];
  const isRecommended = planKey === "PROFESSIONAL";
  const cents =
    interval === "MONTHLY"
      ? plan.prices?.monthlyCents ?? null
      : plan.prices?.annualCents ?? null;
  const suffix = interval === "MONTHLY" ? "/ month" : "/ year";
  const bullets = [
    formatAllowance(plan.limits.vehicles, "vehicles"),
    plan.limits.integrations === "unlimited"
      ? "Unlimited integrations"
      : formatAllowance(plan.limits.integrations, "integrations"),
    ...planFeatureBullets(planKey).slice(0, 4),
  ];

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`relative flex w-full min-w-0 flex-col rounded-xl border p-3 text-left transition-all ${
        selected
          ? "border-indigo-600 bg-indigo-50/70 shadow-sm ring-1 ring-indigo-600/20"
          : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"
      }`}
    >
      {isRecommended && (
        <span className="absolute -top-2.5 left-4 rounded-full bg-blue-600 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
          Recommended
        </span>
      )}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-slate-900">
            {plan.label}
          </h3>
          {interval === "MONTHLY" && (
            <span className="mt-0.5 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              7-day free trial
            </span>
          )}
        </div>
        <span
          className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
            selected ? "border-indigo-600 bg-indigo-600" : "border-slate-300"
          }`}
          aria-hidden="true"
        >
          {selected && <span className="h-2 w-2 rounded-full bg-white" />}
        </span>
      </div>
      <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
        {formatPlanPrice(cents)}
        <span className="ml-1 text-xs font-normal text-slate-500">{suffix}</span>
      </p>
      <ul className="mt-1.5 flex-1 space-y-1">
        {bullets.map((feature) => (
          <li
            key={feature}
            className="flex items-start gap-1.5 text-[12px] leading-4 text-slate-600"
          >
            <span className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true">
              ✓
            </span>
            {feature}
          </li>
        ))}
      </ul>
    </button>
  );
}

export default function OnboardingWizard() {
  const [orgName, setOrgName] = useState("");
  const [fleetSize, setFleetSize] = useState("");
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [plan, setPlan] = useState<BillingPlanKey>("STARTER");
  const [interval, setInterval] = useState<BillingInterval>("MONTHLY");
  const [orgState, orgAction, orgPending] = useActionState<
    OrganizationActionState,
    FormData
  >(createOrganizationAction, {});
  const [checkoutState, checkoutAction, checkoutPending] = useActionState<
    CheckoutActionState,
    FormData
  >(startBillingCheckoutAction, {});
  const compact = useShortViewport();
  const heroRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);

  // Keep the hero panel at the hero image's exact aspect ratio for the
  // current row height so the truck/trailer/headline are never cropped.
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || typeof ResizeObserver === "undefined") return;
    const syncHeroWidth = () => {
      const height = hero.offsetHeight;
      if (height > 0) hero.style.width = `${height * (480 / 948)}px`;
    };
    syncHeroWidth();
    const observer = new ResizeObserver(syncHeroWidth);
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);
  const orgFormRef = useRef<HTMLFormElement>(null);
  const checkoutFormRef = useRef<HTMLFormElement>(null);
  const autoCheckoutArmed = useRef(false);

  // Fleet size suggests a plan while the organization does not exist yet.
  const handleFleetSizeChange = (value: string) => {
    setFleetSize(value);
    if (!organizationId) setPlan(suggestedPlan(value));
  };

  // Once the organization exists, arm the checkout form so the primary
  // CTA can submit it directly.
  useEffect(() => {
    const createdOrganizationId = orgState.organizationId;
    if (createdOrganizationId) {
      queueMicrotask(() => {
        setOrganizationId(createdOrganizationId);
        autoCheckoutArmed.current = true;
      });
    }
  }, [orgState.organizationId]);

  // Automatically continue into Paddle checkout right after the
  // organization is created — the approved flow has no intermediate
  // "Continue" step.
  useEffect(() => {
    if (organizationId && autoCheckoutArmed.current) {
      autoCheckoutArmed.current = false;
      checkoutFormRef.current?.requestSubmit();
    }
  }, [organizationId]);

  useEffect(() => {
    if (checkoutState.url) window.location.assign(checkoutState.url);
  }, [checkoutState.url]);

  const selectedPlan = BILLING_PLANS[plan];
  const priceCents =
    interval === "MONTHLY"
      ? selectedPlan.prices?.monthlyCents ?? null
      : selectedPlan.prices?.annualCents ?? null;
  const isTrialCheckout = interval === "MONTHLY";
  const ctaPending = orgPending || checkoutPending;

  return (
    <main className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {/* Dark navy TRUXERA header */}
      <header className="bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-950 px-6 py-3 text-white sm:px-10">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between">
          <p className="text-sm font-bold uppercase tracking-[0.3em] text-indigo-200">
            TRUXERA
          </p>
          <p className="text-sm font-bold uppercase tracking-[0.25em] text-indigo-200">
            Fleet Intelligence
          </p>
        </div>
      </header>

      <div
        ref={rowRef}
        className="mx-auto grid w-full max-w-[1440px] flex-1 gap-5 px-4 py-4 sm:px-6 lg:flex lg:items-stretch lg:gap-6 lg:py-5"
      >
        {/* Left hero — approved truck/road/mountain scene (reference mockup).
            JS locks the width to the image's native aspect (480/948) of the
            stretched row height so object-cover never crops the truck,
            trailer, or baked headline at any viewport size. */}
        <div
          ref={heroRef}
          className="relative hidden overflow-hidden rounded-2xl lg:block lg:w-[28%] lg:flex-none"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/onboarding-hero.jpg"
            alt="Blue reefer truck on an open road toward mountains at sunset"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        </div>

        {/* Right — large white onboarding card: setup + plan + trial CTA */}
        <section
          className={`w-full self-start rounded-2xl border border-slate-200/80 bg-white shadow-lg shadow-slate-900/[0.05] ring-1 ring-slate-900/[0.02] lg:flex-1 lg:min-w-0 lg:self-center ${
            compact ? "p-4" : "p-4 sm:p-6"
          }`}
        >
          <ProgressSteps current="setup" />

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Set Up Your Fleet
          </h1>
          {!compact && (
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Create your organization to get started with TRUXERA&apos;s
              intelligent fleet operations platform.
            </p>
          )}

          <form
            id="onboarding-org-form"
            ref={orgFormRef}
            action={orgAction}
            className="mt-3 grid gap-3 sm:grid-cols-2"
          >
            <div>
              <label htmlFor="organization-name" className={labelClass}>
                Organization name
              </label>
              <input
                id="organization-name"
                name="name"
                autoComplete="organization"
                required
                minLength={2}
                maxLength={100}
                value={orgName}
                onChange={(event) => setOrgName(event.target.value)}
                aria-invalid={Boolean(orgState.error)}
                aria-describedby={
                  orgState.error ? "organization-error" : undefined
                }
                className={inputClass}
                placeholder="Acme Logistics"
              />
              {orgState.error && (
                <p
                  id="organization-error"
                  role="alert"
                  className="mt-2 text-sm text-rose-600"
                >
                  {orgState.error}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="fleet-size" className={labelClass}>
                Fleet size{" "}
                <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <select
                id="fleet-size"
                name="fleetSize"
                value={fleetSize}
                onChange={(event) => handleFleetSizeChange(event.target.value)}
                className={inputClass}
              >
                {FLEET_SIZE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {!compact && (
                <p className="mt-1 text-[11px] leading-4 text-slate-400">
                  Helps us suggest the right plan — you can change it any time.
                </p>
              )}
            </div>
          </form>

          {/* Choose your plan — same screen, per approved composition */}
          <div className={`border-t border-slate-100 ${compact ? "mt-3 pt-2" : "mt-4 pt-3"}`}>
            <h2 className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
              Choose Your Plan
            </h2>
            {!compact && (
              <p className="mt-0.5 text-[13px] text-slate-600">
                {orgName || "Your organization"} — pick the plan that fits your
                fleet. You can change it later.
              </p>
            )}

            <div className="mt-2.5 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(["MONTHLY", "ANNUAL"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setInterval(value)}
                  aria-pressed={interval === value}
                  className={`rounded-md px-4 py-1.5 text-[13px] font-medium transition-colors sm:px-3.5 sm:py-1 ${
                    interval === value
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {value === "MONTHLY" ? "Monthly" : "Annual"}
                  {value === "ANNUAL" && (
                    <span className="ml-1.5 text-xs font-semibold text-emerald-700">
                      −20%
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
              {ONBOARDING_PLANS.map((planKey) => (
                <PlanCard
                  key={planKey}
                  planKey={planKey}
                  interval={interval}
                  selected={plan === planKey}
                  onSelect={() => setPlan(planKey)}
                />
              ))}
            </div>

            {isTrialCheckout ? (
              <div className="mt-3 rounded-xl border border-emerald-200/80 bg-emerald-50/80 p-3">
                <p className="text-sm font-semibold text-slate-900">
                  7-day free trial · Card required · $0 charged today
                </p>
                {!compact && (
                  <p className="mt-0.5 text-[13px] leading-[18px] text-slate-600">
                    Your payment method is collected securely. You won&apos;t be
                    charged during your trial. If you don&apos;t cancel before
                    the trial ends, your selected plan will begin automatically.
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[13px] leading-[18px] text-slate-600">
                Secure checkout powered by Paddle. You&apos;ll confirm payment
                details before your subscription begins.
              </p>
            )}

            <form
              id="onboarding-checkout-form"
              ref={checkoutFormRef}
              action={checkoutAction}
              className="mt-5"
            >
              <input type="hidden" name="organizationId" value={organizationId ?? ""} />
              <input type="hidden" name="plan" value={plan} />
              <input type="hidden" name="interval" value={interval} />
            </form>

            <div className="mt-3">
              {isTrialCheckout ? (
                <button
                  type="submit"
                  form={
                    organizationId
                      ? "onboarding-checkout-form"
                      : "onboarding-org-form"
                  }
                  disabled={ctaPending || (!organizationId && !orgName.trim())}
                  aria-busy={ctaPending}
                  className={`${buttonPrimaryClass} w-full py-2.5 text-sm font-semibold shadow-md shadow-indigo-600/20 disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  {ctaPending
                    ? organizationId
                      ? "Redirecting to secure checkout…"
                      : "Creating organization…"
                    : `Start 7-Day Free Trial — ${formatPlanPrice(priceCents)}/mo`}
                </button>
              ) : (
                <button
                  type="submit"
                  form={
                    organizationId
                      ? "onboarding-checkout-form"
                      : "onboarding-org-form"
                  }
                  disabled={ctaPending || (!organizationId && !orgName.trim())}
                  aria-busy={ctaPending}
                  className={`${buttonPrimaryClass} w-full py-2.5 text-sm font-semibold shadow-md shadow-indigo-600/20 disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  {ctaPending
                    ? organizationId
                      ? "Redirecting to secure checkout…"
                      : "Creating organization…"
                    : `Continue to secure checkout — ${formatPlanPrice(priceCents)}/yr`}
                </button>
              )}
              {isTrialCheckout && !ctaPending && (
                <p className="mt-1.5 text-center text-xs text-slate-500">
                  Cancel anytime before your trial ends.
                </p>
              )}
              {checkoutState.error && (
                <p className="mt-2 text-center text-sm text-rose-600">
                  {checkoutState.error}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
