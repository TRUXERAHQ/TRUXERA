import { PublicLegalPage } from "../legal-page";

export default function TermsPage() {
  return (
    <PublicLegalPage title="Terms of Service">
      <p>
        These Terms of Service govern your use of TRUXERA, a fleet operations
        and recovery platform provided by TRUXERA.
      </p>
      <p>
        By creating an account or using the service, you agree to use TRUXERA
        only for lawful business purposes and in accordance with your
        subscription plan.
      </p>
      <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4 text-sm">
        The full Terms of Service document is being finalized and will be
        published here. For questions, see our{" "}
        <a href="/contact" className="text-[var(--primary-hover)] underline">
          Contact
        </a>{" "}
        page.
      </p>
    </PublicLegalPage>
  );
}
