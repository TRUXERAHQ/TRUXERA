import { PublicLegalPage } from "../legal-page";

export default function TermsPage() {
  return (
    <PublicLegalPage title="Terms of Service">
      <p>
        <strong>Effective Date:</strong> December 4, 2026
      </p>
      <p>
        These Terms of Service (“Terms”) govern your access to and use of
        TRUXERA, a fleet operations and recovery platform (“TRUXERA,” “we,”
        “us,” or “our”).
      </p>
      <p>
        By creating an account, starting a trial, purchasing a subscription,
        or using TRUXERA, you agree to these Terms.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">1. The Service</h2>
      <p>
        TRUXERA provides software for fleet operations, operational analysis,
        disruption detection, recovery recommendations, and related workflow
        and reporting capabilities.
      </p>
      <p>
        TRUXERA is designed to assist fleet and dispatch teams. Its
        recommendations are informational and operational support only.{" "}
        <strong>
          The dispatcher, fleet operator, or other authorized user remains
          responsible for making final operational decisions.
        </strong>
      </p>
      <p>
        TRUXERA does not guarantee that any recommendation will prevent
        delays, reduce costs, improve fleet performance, or produce a
        particular operational outcome.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">2. Eligibility and Accounts</h2>
      <p>
        You must provide accurate information when creating an account and
        keep your account information reasonably current.
      </p>
      <p>
        You are responsible for maintaining the confidentiality of your
        account credentials and for activities performed through your
        account.
      </p>
      <p>
        You must not use TRUXERA for unlawful purposes or attempt to gain
        unauthorized access to the service, another customer&apos;s account, or
        TRUXERA&apos;s systems.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">3. Subscriptions and Billing</h2>
      <p>
        TRUXERA is offered through paid subscription plans displayed on the
        TRUXERA website.
      </p>
      <p>
        Current plans and pricing are displayed at checkout and may include
        monthly and annual billing options.
      </p>
      <p>
        Payments are processed by <strong>Paddle</strong>, our payment service
        provider. Paddle may process payments, taxes, invoices, and related
        billing information according to its applicable terms and policies.
      </p>
      <p>
        Your subscription renews automatically at the applicable billing
        interval unless cancelled before the next renewal.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">4. Free Trial</h2>
      <p>
        TRUXERA may offer a <strong>7-day trial</strong> for eligible new
        customers.
      </p>
      <p>
        A valid payment method may be required to start a trial. No
        subscription charge is made at the time the eligible trial begins.
      </p>
      <p>
        Unless cancelled before the trial ends, the subscription may convert
        to the selected paid plan and the applicable subscription charge may
        be processed.
      </p>
      <p>
        TRUXERA may limit trial eligibility where an account, organization,
        payment method, or other information indicates that a trial has
        previously been used.
      </p>
      <p>
        TRUXERA may change, suspend, or discontinue trial offers at any time.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">5. Cancellation</h2>
      <p>
        You may cancel your subscription through the available TRUXERA or
        Paddle customer billing portal.
      </p>
      <p>
        Cancellation prevents future renewal. Unless otherwise stated in the
        applicable refund policy, cancellation does not automatically create
        a right to a refund for amounts already charged.
      </p>
      <p>
        Access to paid features may continue until the end of the applicable
        paid billing period, unless otherwise stated at cancellation.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">6. Refunds</h2>
      <p>
        Refund eligibility is governed by the{" "}
        <strong>TRUXERA Refund &amp; Cancellation Policy</strong>, which forms
        part of these Terms.
      </p>
      <p>
        Except where required by applicable law or expressly provided in that
        policy, subscription fees are non-refundable.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">7. Customer Data</h2>
      <p>
        You retain ownership of data and content that you submit to TRUXERA
        (“Customer Data”).
      </p>
      <p>
        You grant TRUXERA the limited rights necessary to host, process,
        transmit, display, and otherwise use Customer Data solely to provide,
        maintain, secure, and improve the service.
      </p>
      <p>
        You are responsible for ensuring that you have the necessary rights
        and permissions to submit Customer Data to TRUXERA.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">8. Integrations</h2>
      <p>
        TRUXERA may support integrations with third-party services, including
        fleet, telematics, transportation, or operational systems.
      </p>
      <p>
        Third-party integrations may require separate accounts, credentials,
        permissions, approvals, or agreements.
      </p>
      <p>
        TRUXERA is not responsible for outages, inaccurate information,
        changes, limitations, or other failures originating from
        third-party services.
      </p>
      <p>
        Availability of a particular integration is not guaranteed and may
        change over time.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">9. Operational Information and Recommendations</h2>
      <p>
        TRUXERA may analyze operational information and generate alerts, risk
        assessments, recommendations, summaries, and other outputs.
      </p>
      <p>
        These outputs are intended to support human decision-making. They are{" "}
        <strong>
          not guarantees, forecasts of certainty, or substitutes for
          professional operational judgment
        </strong>
        .
      </p>
      <p>
        You are responsible for verifying relevant information and deciding
        whether and how to act on any recommendation.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">10. Intellectual Property</h2>
      <p>
        TRUXERA and its software, interface, design, branding, documentation,
        and underlying technology are owned by or licensed to TRUXERA and are
        protected by applicable intellectual-property laws.
      </p>
      <p>
        Except as expressly permitted by these Terms, you may not copy,
        modify, distribute, sell, lease, reverse engineer, or create
        derivative works from the service.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">11. Acceptable Use</h2>
      <p>You must not:</p>
      <ul className="list-disc space-y-1 pl-6">
        <li>use TRUXERA for unlawful activity;</li>
        <li>interfere with or disrupt the service;</li>
        <li>attempt to bypass security or access controls;</li>
        <li>access accounts or data without authorization;</li>
        <li>introduce malicious code or harmful content;</li>
        <li>
          scrape or systematically extract service data without permission;
        </li>
        <li>
          resell or sublicense the service unless expressly authorized.
        </li>
      </ul>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">12. Service Availability</h2>
      <p>
        TRUXERA aims to provide a reliable service but does not guarantee
        uninterrupted or error-free availability.
      </p>
      <p>
        The service may occasionally be unavailable because of maintenance,
        upgrades, security events, infrastructure failures, third-party
        services, or circumstances beyond our reasonable control.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">13. Disclaimer</h2>
      <p>
        To the maximum extent permitted by applicable law, TRUXERA is
        provided on an “as is” and “as available” basis.
      </p>
      <p>
        TRUXERA does not warrant that the service will always be accurate,
        uninterrupted, secure, or suitable for every operational
        requirement.
      </p>
      <p>
        Operational decisions remain the responsibility of the customer and
        its authorized personnel.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">14. Limitation of Liability</h2>
      <p>
        To the maximum extent permitted by applicable law, TRUXERA will not be
        liable for indirect, incidental, special, consequential, exemplary,
        or punitive damages, or for lost profits, lost revenue, lost business
        opportunities, or operational losses arising from use of or
        inability to use the service.
      </p>
      <p>
        To the maximum extent permitted by applicable law, TRUXERA&apos;s
        aggregate liability arising out of or relating to the service will
        not exceed the fees paid by the customer to TRUXERA for the service
        during the twelve months preceding the event giving rise to the
        claim.
      </p>
      <p>
        Nothing in these Terms excludes liability that cannot legally be
        excluded.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">15. Suspension and Termination</h2>
      <p>
        We may suspend or terminate access where reasonably necessary to
        protect the service, comply with law, address security concerns, or
        respond to material violations of these Terms.
      </p>
      <p>You may stop using TRUXERA at any time.</p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">16. Changes to These Terms</h2>
      <p>
        We may update these Terms from time to time. Updated Terms will be
        published on this page with a revised effective date.
      </p>
      <p>
        Your continued use of TRUXERA after an update becomes effective
        constitutes acceptance of the updated Terms, to the extent permitted
        by applicable law.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">17. Governing Law</h2>
      <p>
        These Terms are governed by the laws applicable to TRUXERA, subject
        to any mandatory consumer or other applicable legal protections.
      </p>
      <p>
        If a specific governing-law or jurisdiction provision is required for
        your business structure or applicable law, it should be reviewed and
        finalized with qualified legal counsel before relying on it.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">18. Contact</h2>
      <p>For questions regarding these Terms:</p>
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
