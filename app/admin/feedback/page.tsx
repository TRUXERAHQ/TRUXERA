import { Suspense } from "react";
import Link from "next/link";
import { requireTruxeraStaff } from "@/src/auth/require-truxera-staff";
import { listFeedbackForStaff } from "@/src/prisma/admin-data";
import { isAdminFeedbackStatus, type AdminFeedbackStatus } from "@/src/admin/policy";
import { Badge, Panel } from "@/app/dashboard/ui";
import type { BadgeTone } from "@/app/dashboard/ui";

type Props = { searchParams: Promise<{ status?: string }> };

function fmt(value: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

function tone(s: string): BadgeTone {
  if (s === "RESPONDED") return "success";
  if (s === "ARCHIVED") return "neutral";
  return "info";
}

const selectClass = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800";

export default function AdminFeedbackPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Loading…</main>}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: Props) {
  await requireTruxeraStaff();
  const query = await searchParams;
  const status =
    query.status && isAdminFeedbackStatus(query.status)
      ? (query.status as AdminFeedbackStatus)
      : undefined;
  const items = await listFeedbackForStaff({ status });

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-500">
            TRUXERA Internal — Read-only
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Feedback inbox</h1>
          <p className="mt-1 text-sm text-slate-600">
            {items.length} submission{items.length === 1 ? "" : "s"}
            {status ? ` · filtered: ${status.toLowerCase()}` : ""}
          </p>
        </header>

        <Panel title="Filter">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Status
              <select name="status" defaultValue={status ?? ""} className={selectClass}>
                <option value="">All statuses</option>
                {["NEW", "RESPONDED", "ARCHIVED"].map((s) => (
                  <option key={s} value={s}>{s.toLowerCase()}</option>
                ))}
              </select>
            </label>
            <button className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--nav-active-text)] hover:bg-[var(--primary-hover)]">Apply</button>
            {status && <Link href="/admin/feedback" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">Clear</Link>}
          </form>
        </Panel>

        <Panel title="Submissions">
          {items.length === 0 ? (
            <p className="text-sm text-slate-500">No feedback{status ? " matches this filter" : " yet"}.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((f) => (
                <li key={f.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={tone(f.status)}>{f.status.toLowerCase()}</Badge>
                    <Badge tone="neutral">{f.type.toLowerCase().replaceAll("_", " ")}</Badge>
                    {f.rating !== null && <Badge tone="neutral">★ {f.rating}/5</Badge>}
                  </div>
                  <Link href={`/admin/feedback/${f.id}`} className="mt-1 block text-sm font-semibold text-indigo-700 hover:underline">
                    {f.subject}
                  </Link>
                  <p className="line-clamp-2 text-xs text-slate-600">{f.message}</p>
                  <p className="text-xs text-slate-500">
                    {f.organizationName} · {f.userName} ({f.userEmail}) · {fmt(f.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </main>
  );
}
