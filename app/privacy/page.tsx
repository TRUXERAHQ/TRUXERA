import { PublicLegalPage } from "../legal-page";

export default function PrivacyPage() {
  return (
    <PublicLegalPage title="Privacy Policy">
      <p>
        <strong>Effective Date:</strong> December 4, 2026
      </p>
      <p>
        This Privacy Policy explains how TRUXERA (“TRUXERA,” “we,” “us,” or
        “our”) collects, uses, and protects information when you use our
        fleet operations and recovery platform.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">1. Information We Collect</h2>
      <p>Depending on how you use TRUXERA, we may collect:</p>

      <h3 className="pt-2 font-semibold text-[var(--text)]">Account Information</h3>
      <ul className="list-disc space-y-1 pl-6">
        <li>name;</li>
        <li>email address;</li>
        <li>Google account information used for authentication;</li>
        <li>organization and account information.</li>
      </ul>

      <h3 className="pt-2 font-semibold text-[var(--text)]">Operational Information</h3>
      <p>
        Customers may provide operational information required to use
        TRUXERA, which may include:
      </p>
      <ul className="list-disc space-y-1 pl-6">
        <li>vehicle information;</li>
        <li>driver or personnel identifiers;</li>
        <li>load and shipment information;</li>
        <li>pickup and delivery information;</li>
        <li>estimated arrival information;</li>
        <li>delivery windows;</li>
        <li>operational status;</li>
        <li>fleet and dispatch information;</li>
        <li>information imported through supported integrations.</li>
      </ul>

      <h3 className="pt-2 font-semibold text-[var(--text)]">Billing Information</h3>
      <p>
        Payments are processed by our payment provider, <strong>Paddle</strong>.
      </p>
      <p>
        TRUXERA may receive subscription, transaction, billing status, and
        related account information from Paddle. Payment-card details are
        generally handled by Paddle rather than stored directly by TRUXERA.
      </p>

      <h3 className="pt-2 font-semibold text-[var(--text)]">Technical Information</h3>
      <p>We may automatically receive information such as:</p>
      <ul className="list-disc space-y-1 pl-6">
        <li>IP address;</li>
        <li>browser and device information;</li>
        <li>authentication and session information;</li>
        <li>logs;</li>
        <li>timestamps;</li>
        <li>security and diagnostic information.</li>
      </ul>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">2. How We Use Information</h2>
      <p>We use information to:</p>
      <ul className="list-disc space-y-1 pl-6">
        <li>provide and operate TRUXERA;</li>
        <li>authenticate users;</li>
        <li>manage organizations and accounts;</li>
        <li>analyze fleet operations;</li>
        <li>generate operational alerts and recovery recommendations;</li>
        <li>provide reports and summaries;</li>
        <li>process subscriptions and billing;</li>
        <li>maintain security;</li>
        <li>detect abuse and unauthorized access;</li>
        <li>troubleshoot and improve the service;</li>
        <li>communicate with customers about the service;</li>
        <li>comply with applicable legal obligations.</li>
      </ul>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">3. Operational Analysis</h2>
      <p>
        TRUXERA processes operational data to identify conditions, risks,
        disruptions, and potential recovery actions.
      </p>
      <p>
        These analyses are intended to assist authorized fleet and dispatch
        personnel. They do not replace human decision-making.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">4. Third-Party Services</h2>
      <p>
        TRUXERA may use third-party providers to operate parts of the
        service, including:
      </p>
      <ul className="list-disc space-y-1 pl-6">
        <li>Google, for authentication;</li>
        <li>Paddle, for payments and subscription management;</li>
        <li>
          hosting, database, infrastructure, security, analytics, and other
          service providers necessary to operate TRUXERA;
        </li>
        <li>
          third-party fleet or transportation systems where a customer
          explicitly enables an integration.
        </li>
      </ul>
      <p>
        Third parties may process information according to their own privacy
        policies and contractual obligations.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">5. Integrations</h2>
      <p>
        When a customer connects a third-party service, TRUXERA may access
        information authorized by that customer through the applicable
        integration.
      </p>
      <p>
        Customers are responsible for ensuring that they have appropriate
        authorization to connect third-party systems and provide the relevant
        information to TRUXERA.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">6. Data Retention</h2>
      <p>
        We retain information for as long as reasonably necessary to provide
        the service, maintain business and security records, resolve disputes,
        enforce agreements, and comply with applicable legal obligations.
      </p>
      <p>
        Retention periods may vary depending on the type of information and
        the circumstances.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">7. Data Security</h2>
      <p>
        We use reasonable technical and organizational safeguards designed to
        protect information against unauthorized access, loss, misuse,
        alteration, or disclosure.
      </p>
      <p>No internet-based service can guarantee absolute security.</p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">8. Data Sharing</h2>
      <p>We do not sell customer operational data.</p>
      <p>We may disclose information:</p>
      <ul className="list-disc space-y-1 pl-6">
        <li>to service providers that help us operate TRUXERA;</li>
        <li>when authorized by the customer;</li>
        <li>
          when necessary to comply with applicable law or legal process;
        </li>
        <li>
          to protect the rights, security, and property of TRUXERA, customers,
          or others;
        </li>
        <li>
          in connection with a business transfer, merger, acquisition, or
          similar transaction.
        </li>
      </ul>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">9. Your Rights</h2>
      <p>
        Depending on applicable law, you may have rights regarding your
        personal information, including rights to access, correction,
        deletion, restriction, or objection.
      </p>
      <p>Requests may be submitted using the contact information below.</p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">10. Children&apos;s Privacy</h2>
      <p>
        TRUXERA is intended for business and professional use and is not
        directed toward children.
      </p>
      <p>
        We do not knowingly collect personal information from children in
        violation of applicable law.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">11. International Processing</h2>
      <p>
        TRUXERA and its service providers may process information in countries
        other than the country in which you are located.
      </p>
      <p>
        Where required, appropriate safeguards will be used for international
        data transfers.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">12. Changes to This Policy</h2>
      <p>
        We may update this Privacy Policy from time to time. Changes will be
        published on this page with a revised effective date.
      </p>

      <h2 className="pt-4 text-xl font-bold text-[var(--text)]">13. Contact</h2>
      <p>Privacy questions or requests may be sent to:</p>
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
