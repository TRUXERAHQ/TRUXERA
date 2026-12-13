"use client";

import { buttonPrimaryClass } from "./dashboard/ui";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 py-12 text-[var(--text)]">
      <section className="w-full max-w-lg rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-[var(--shadow)]">
        <span
          aria-hidden="true"
          className="mx-auto block h-2.5 w-2.5 rounded-full bg-[var(--tone-danger-text)]"
        />
        <h1 className="mt-3 text-xl font-bold">Dashboard unavailable</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
          The request could not be completed. Please try again.
        </p>
        <button
          onClick={reset}
          className={`${buttonPrimaryClass} mt-6`}
        >
          Try again
        </button>
      </section>
    </main>
  );
}
