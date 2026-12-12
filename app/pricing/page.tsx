import Link from "next/link";
import { BILLING_PLANS } from "@/src/billing/billing";
import { PricingCard, PublicFooter } from "../landing";

export const metadata = {
  title: "Pricing — TRUXERA",
};

export default function PricingPage() {
  return (
    <main className="min-h-screen bg-background text-[var(--text)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface-2)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="text-lg font-bold tracking-tight">
            TRUXERA
          </Link>
          <nav className="flex items-center gap-4 text-sm font-semibold">
            <Link
              href="/login"
              className="text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-[var(--nav-active-text)] transition-colors hover:bg-[var(--primary-hover)]"
            >
              Start 7-Day Free Trial
            </Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 py-16">
        <h1 className="text-3xl font-bold tracking-tight text-[var(--text)] sm:text-4xl">
          Simple pricing that scales with your fleet
        </h1>
        <p className="mt-3 max-w-2xl text-[var(--text-muted)]">
          Every plan starts with a 7-day free trial. Card required · $0 charged
          today · Cancel anytime.
        </p>
        <div className="mt-10 grid gap-6 sm:grid-cols-2">
          <PricingCard plan={BILLING_PLANS.STARTER} />
          <PricingCard plan={BILLING_PLANS.PROFESSIONAL} featured />
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
