import { Suspense } from "react";
import Link from "next/link";
import { requireTruxeraStaff } from "@/src/auth/require-truxera-staff";

const sections = [
  {
    href: "/admin/support",
    title: "Support inbox",
    description:
      "Customer support requests — review conversations, reply as TRUXERA staff, and manage request status.",
  },
  {
    href: "/admin/feedback",
    title: "Feedback inbox",
    description:
      "Customer feedback and product suggestions — respond to submissions and track their status.",
  },
  {
    href: "/admin/users",
    title: "Users",
    description:
      "Customer accounts — search users, view organizations and history, suspend, block, or remove access.",
  },
  {
    href: "/admin/integrations",
    title: "Integrations",
    description:
      "Cross-organization view of customer integrations, provider connections, and sync health.",
  },
] as const;

export default function AdminDashboardPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-50 p-8 text-slate-600">
          Loading…
        </main>
      }
    >
      <Content />
    </Suspense>
  );
}

async function Content() {
  await requireTruxeraStaff();

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-500">
            TRUXERA Internal
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            Admin dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Internal staff tools for customer support, feedback, accounts,
            and integrations.
          </p>
        </header>

        <ul className="grid gap-4 sm:grid-cols-2">
          {sections.map((section) => (
            <li key={section.href}>
              <Link
                href={section.href}
                className="block h-full rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm transition hover:border-indigo-300 hover:shadow"
              >
                <h2 className="text-base font-semibold text-slate-900">
                  {section.title}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {section.description}
                </p>
                <span className="mt-3 inline-block text-sm font-semibold text-indigo-700">
                  Open →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
