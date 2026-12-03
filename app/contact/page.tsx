import Link from "next/link";
import { PublicLegalPage } from "../legal-page";

export default function ContactPage() {
  return (
    <PublicLegalPage title="Contact">
      <p>
        For sales, support, or billing questions about TRUXERA, reach us
        through the channels below.
      </p>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          Existing customers: use the{" "}
          <Link href="/login" className="text-[var(--primary-hover)] underline">
            Support
          </Link>{" "}
          area inside your dashboard after signing in.
        </li>
        <li>
          General inquiries: our public contact email will be published here
          shortly.
        </li>
      </ul>
      <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4 text-sm">
        A dedicated public contact email address is being finalized and will
        be added to this page.
      </p>
    </PublicLegalPage>
  );
}
