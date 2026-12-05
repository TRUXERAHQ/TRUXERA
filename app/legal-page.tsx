import Link from "next/link";
import type { ReactNode } from "react";

export function PublicLegalPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-background text-[var(--text)]">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
        <Link
          href="/"
          className="text-sm font-semibold text-[var(--primary-hover)] hover:underline"
        >
          ← TRUXERA
        </Link>
        <h1 className="mt-6 text-3xl font-bold tracking-tight">{title}</h1>
        <div className="mt-8 space-y-4 text-[var(--text-muted)]">
          {children}
        </div>
      </div>
      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6 text-sm text-[var(--text-muted)] sm:px-6">
          <Link href="/terms" className="hover:text-[var(--text)]">
            Terms of Service
          </Link>
          <Link href="/privacy" className="hover:text-[var(--text)]">
            Privacy Policy
          </Link>
          <Link href="/refund" className="hover:text-[var(--text)]">
            Refund Policy
          </Link>
          <Link href="/contact" className="hover:text-[var(--text)]">
            Contact
          </Link>
        </div>
      </footer>
    </main>
  );
}
