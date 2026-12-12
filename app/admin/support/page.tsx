import { Suspense } from "react";
import Link from "next/link";
import { requireTruxeraStaff } from "@/src/auth/require-truxera-staff";
import { listSupportRequestsForStaff } from "@/src/prisma/admin-data";
import { isAdminSupportStatus, type AdminSupportStatus } from "@/src/admin/policy";
import { Badge, Panel } from "@/app/dashboard/ui";
import type { BadgeTone } from "@/app/dashboard/ui";

type Props = {
  searchParams: Promise<{ status?: string }>;
};

function formatDateTime(value: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

function statusTone(status: string): BadgeTone {
  if (status === "RESOLVED" || status === "CLOSED") return "success";
  if (status === "IN_PROGRESS" || status === "WAITING_FOR_CUSTOMER") return "warning";
  return "info";
}

function priorityTone(priority: string): BadgeTone {
  if (priority === "URGENT" || priority === "HIGH") return "danger";
  if (priority === "NORMAL") return "neutral";
  return "neutral";
}

const selectClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800";

export default function AdminSupportPage({ searchParams }: Props) {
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
    query.status && isAdminSupportStatus(query.status)
      ? (query.status as AdminSupportStatus)
      : undefined;
  const items = await listSupportRequestsForStaff({ status });

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-500">
            TRUXERA Internal — Read-only conversations
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Support inbox</h1>
          <p className="mt-1 text-sm text-slate-600">
            {items.length} request{items.length === 1 ? "" : "s"}
            {status ? ` · filtered: ${status.toLowerCase().replaceAll("_", " ")}` : ""}
          </p>
        </header>

        <Panel title="Filter">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Status
              <select name="status" defaultValue={status ?? ""} className={selectClass}>
                <option value="">All statuses</option>
                {["OPEN", "IN_PROGRESS", "WAITING_FOR_CUSTOMER", "RESOLVED", "CLOSED"].map((s) => (
                  <option key={s} value={s}>{s.toLowerCase().replaceAll("_", " ")}</option>
                ))}
              </select>
            </label>
            <button className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--nav-active-text)] hover:bg-[var(--primary-hover)]">
              Apply
            </button>
            {status && (
              <Link href="/admin/support" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
                Clear
              </Link>
            )}
          </form>
        </Panel>

        <Panel title="Requests">
          {items.length === 0 ? (
            <p className="text-sm text-slate-500">No support requests{status ? " match this filter" : " yet"}.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((r) => (
                <li key={r.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={statusTone(r.status)}>{r.status.toLowerCase().replaceAll("_", " ")}</Badge>
                    <Badge tone={priorityTone(r.priority)}>{r.priority.toLowerCase()}</Badge>
                    <Badge tone="neutral">{r.category.toLowerCase().replaceAll("_", " ")}</Badge>
                    {r.status === "OPEN" && <Badge tone="info">new</Badge>}
                  </div>
                  <Link
                    href={`/admin/support/${r.id}`}
                    className="mt-1 block text-sm font-semibold text-indigo-700 hover:underline"
                  >
                    {r.subject}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {r.organizationName} · {r.requesterName} ({r.requesterEmail}) · {r.reference} · {formatDateTime(r.createdAt)}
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
