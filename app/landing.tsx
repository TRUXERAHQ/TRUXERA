import Link from "next/link";
import { BILLING_PLANS } from "@/src/billing/billing";
import { TruckLineArt } from "./truck-line-art";

const WORKFLOW_STEPS = [
  "Detect operational risk from live delivery, fleet, and event data.",
  "Predict disruption before it impacts the delivery window.",
  "Recommend a recovery option with evidence — capacity fit, availability, and conflicts.",
  "Recover by reassigning loads, trucks, or drivers with full history.",
  "Measure impact against recorded timing and operational data.",
  "Generate an executive summary of what happened and what changed.",
] as const;

function formatUsd(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

export function PublicFooter() {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--surface-2)]">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm text-[var(--text-muted)] sm:flex-row">
        <p className="font-semibold text-[var(--text)]">TRUXERA</p>
        <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          <Link href="/terms" className="hover:text-[var(--text)]">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-[var(--text)]">
            Privacy
          </Link>
          <Link href="/refund" className="hover:text-[var(--text)]">
            Refund &amp; Cancellation
          </Link>
          <Link href="/contact" className="hover:text-[var(--text)]">
            Contact
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export function PricingCard({
  plan,
  featured,
}: {
  plan: (typeof BILLING_PLANS)["STARTER" | "PROFESSIONAL"];
  featured?: boolean;
}) {
  const prices = plan.prices!;
  return (
    <div
      className={`flex flex-col rounded-2xl border bg-[var(--surface)] p-6 shadow-sm ${
        featured
          ? "border-[var(--primary)] ring-1 ring-[var(--primary)]"
          : "border-[var(--border)]"
      }`}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold text-[var(--text)]">{plan.label}</h3>
        {featured ? (
          <span className="rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--primary-hover)]">
            Recommended
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        {plan.description}
      </p>
      <div className="mt-5">
        <p className="text-3xl font-bold text-[var(--text)]">
          {formatUsd(prices.monthlyCents!)}
          <span className="text-base font-medium text-[var(--text-muted)]">
            /month
          </span>
        </p>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          or {formatUsd(prices.annualCents!)}/year — save 20%
        </p>
      </div>
      <ul className="mt-5 flex-1 space-y-2 text-sm text-[var(--text)]">
        <li>
          Up to {plan.limits.vehicles === "unlimited" ? "unlimited" : plan.limits.vehicles} vehicles
        </li>
        <li>
          {plan.limits.integrations === "unlimited"
            ? "Unlimited integrations"
            : `Up to ${plan.limits.integrations} integration${plan.limits.integrations === 1 ? "" : "s"}`}
        </li>
      </ul>
      <Link
        href="/signup"
        className={`mt-6 block rounded-lg px-4 py-2.5 text-center text-sm font-semibold ${
          featured
            ? "bg-[var(--primary)] text-[var(--nav-active-text)] hover:bg-[var(--primary-hover)]"
            : "border border-[var(--border-strong)] text-[var(--text)] hover:bg-[var(--surface-2)]"
        }`}
      >
        Start 7-Day Free Trial
      </Link>
    </div>
  );
}

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-background text-[var(--text)]">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-950 text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-16 lg:grid-cols-[1.1fr_1fr] lg:py-24">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.3em] text-indigo-200">
              TRUXERA
            </p>
            <h1 className="mt-4 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
              AI-Powered Intelligent Fleet Operations &amp; Recovery Platform
            </h1>
            <p className="mt-4 text-lg text-indigo-200/90">
              Detect Risk. Predict Disruption. Recommend Recovery. Measure
              Impact.
            </p>
            <p className="mt-5 max-w-xl text-base leading-7 text-indigo-100/80">
              TRUXERA gives dispatch teams deterministic, evidence-backed
              risk analysis for every delivery — and a clear recovery path
              when a truck, driver, or schedule goes wrong. Recommendations
              are advisory; the dispatcher always makes the final call.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/signup"
                className="rounded-lg bg-[var(--primary)] px-6 py-3 text-sm font-semibold text-[var(--nav-active-text)] shadow-md transition-colors hover:bg-[var(--primary-hover)]"
              >
                Start 7-Day Free Trial
              </Link>
              <Link
                href="/login"
                className="rounded-lg border border-white/25 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                Sign in
              </Link>
            </div>
            <p className="mt-4 text-xs text-indigo-200/70">
              7-day free trial · Card required · $0 charged today
            </p>
          </div>
          <div className="hidden lg:block">
            <TruckLineArt tall className="h-auto w-full" />
          </div>
        </div>
      </section>

      {/* Workflow */}
      <section className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text)]">
          From risk signal to measured recovery
        </h2>
        <p className="mt-2 max-w-2xl text-[var(--text-muted)]">
          TRUXERA turns recorded fleet and delivery data into an explainable
          operational workflow — every step backed by evidence, never a
          black-box prediction.
        </p>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {WORKFLOW_STEPS.map((step, index) => (
            <li
              key={step}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--primary-hover)]">
                Step {index + 1}
              </span>
              <p className="mt-2 text-sm leading-6 text-[var(--text)]">{step}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Pricing */}
      <section className="border-t border-[var(--border)] bg-[var(--surface-2)]">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Simple pricing that scales with your fleet
          </h2>
          <p className="mt-2 text-[var(--text-muted)]">
            Every plan starts with a 7-day free trial. Card required · $0
            charged today · Cancel anytime.
          </p>
          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            <PricingCard plan={BILLING_PLANS.STARTER} />
            <PricingCard plan={BILLING_PLANS.PROFESSIONAL} featured />
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
