import { PublicLegalPage } from "../legal-page";

export default function RefundPage() {
  return (
    <PublicLegalPage title="Refund &amp; Cancellation Policy">
      <p>
        <strong>Effective Date:</strong> December 4, 2026
      </p>
      <p>
        This Refund &amp; Cancellation Policy explains how cancellations,
        trials, renewals, and refunds work for TRUXERA subscriptions.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">1. Free Trial</h2>
      <p>
        Eligible new customers may receive a <strong>7-day trial</strong>.
      </p>
      <p>
        A valid payment method may be required to start the trial. The trial
        itself does not create an immediate subscription charge.
      </p>
      <p>
        If you do not want the subscription to continue after the trial, you
        must cancel before the trial ends.
      </p>
      <p>
        TRUXERA may restrict trial eligibility where an account or customer
        has previously used a trial.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">2. Subscription Charges</h2>
      <p>
        After a trial ends, or when a customer purchases a paid subscription
        without a trial, the applicable subscription fee is charged according
        to the selected billing interval.
      </p>
      <p>
        Subscriptions may be billed monthly or annually depending on the plan
        selected.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">3. Cancellation</h2>
      <p>
        You may cancel your subscription through the available TRUXERA/Paddle
        customer billing portal.
      </p>
      <p>Cancellation stops future automatic renewal.</p>
      <p>
        Unless otherwise required by applicable law, cancellation does not
        automatically refund charges that have already been processed.
      </p>
      <p>
        Your access may continue through the end of the applicable paid
        billing period.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">4. Refund Requests</h2>
      <p>
        If you believe you were charged incorrectly or have another billing
        issue, contact:
      </p>
      <p>
        <strong>contact@truxera.net</strong>
      </p>
      <p>
        Please include the account email and relevant transaction information.
      </p>
      <p>
        Refund requests are reviewed individually where appropriate and
        subject to applicable law and the terms presented at the time of
        purchase.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">5. Annual Subscriptions</h2>
      <p>
        Annual subscriptions are charged for the selected annual billing
        period.
      </p>
      <p>
        Cancelling an annual subscription normally prevents the next renewal
        but does not automatically create a refund for the unused portion of
        the current annual term, except where required by applicable law or
        approved by TRUXERA.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">6. Duplicate or Incorrect Charges</h2>
      <p>
        If you believe you have been charged more than once for the same
        subscription or have received an incorrect charge, contact us
        promptly.
      </p>
      <p>
        We will investigate the issue and, where appropriate, coordinate with
        our payment provider to correct the charge.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">7. Proration</h2>
      <p>
        Unless explicitly stated at checkout or otherwise required by
        applicable law, TRUXERA does not guarantee prorated refunds or
        credits for partial billing periods.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">8. Paddle</h2>
      <p>
        Payments are processed through Paddle. Certain billing, payment, tax,
        and refund processing may therefore be subject to Paddle&apos;s applicable
        terms and procedures.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">9. Policy Changes</h2>
      <p>
        We may update this policy from time to time. Changes will be published
        on this page with a revised effective date.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">10. Contact</h2>
      <p>For billing, cancellation, or refund questions:</p>
      <p>
        <strong>TRUXERA</strong>
        <br />
        Email: <strong>contact@truxera.net</strong>
      </p>

      <p className="pt-6 text-sm font-semibold text-[var(--text)]">
        TRUXERA — Fleet Operations &amp; Recovery Platform
      </p>
    </PublicLegalPage>
  );
}
