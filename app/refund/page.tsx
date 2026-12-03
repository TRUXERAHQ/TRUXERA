import { PublicLegalPage } from "../legal-page";

export default function RefundPage() {
  return (
    <PublicLegalPage title="Refund Policy">
      <p>
        TRUXERA subscriptions are billed monthly or annually in advance.
        Charges are processed securely by Paddle.
      </p>
      <p>
        You can cancel your subscription at any time from the billing page in
        your dashboard; cancellation takes effect at the end of the current
        billing period.
      </p>
      <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4 text-sm">
        The full Refund Policy document is being finalized and will be
        published here. For questions, see our{" "}
        <a href="/contact" className="text-[var(--primary-hover)] underline">
          Contact
        </a>{" "}
        page.
      </p>
    </PublicLegalPage>
  );
}
