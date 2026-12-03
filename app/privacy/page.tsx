import { PublicLegalPage } from "../legal-page";

export default function PrivacyPage() {
  return (
    <PublicLegalPage title="Privacy Policy">
      <p>
        TRUXERA is committed to protecting your privacy. This Privacy Policy
        explains what information we collect, how we use it, and the choices
        you have.
      </p>
      <p>
        We collect account information, organization and fleet operational
        data you enter, and limited technical data needed to operate the
        service. We do not sell personal information.
      </p>
      <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4 text-sm">
        The full Privacy Policy document is being finalized and will be
        published here. For questions, see our{" "}
        <a href="/contact" className="text-[var(--primary-hover)] underline">
          Contact
        </a>{" "}
        page.
      </p>
    </PublicLegalPage>
  );
}
