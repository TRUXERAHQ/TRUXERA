import { Suspense } from "react";
import Link from "next/link";
import { requireTruxeraStaff } from "@/src/auth/require-truxera-staff";
import { listUsersForStaff } from "@/src/prisma/admin-data";
import { isAdminUserStatus, type AdminUserStatus } from "@/src/admin/policy";
import { UserStatusActions } from "./user-actions";
import { Badge, Panel } from "@/app/dashboard/ui";
import type { BadgeTone } from "@/app/dashboard/ui";

type Props = { searchParams: Promise<{ q?: string; status?: string }> };

function tone(s: string): BadgeTone {
  if (s === "ACTIVE") return "success";
  if (s === "SUSPENDED") return "warning";
  if (s === "BLOCKED" || s === "REMOVED") return "danger";
  return "neutral";
}

const inputClass = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800";

export default function AdminUsersPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Loading…</main>}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: Props) {
  await requireTruxeraStaff();
  const query = await searchParams;
  const statusFilter =
    query.status && isAdminUserStatus(query.status)
      ? (query.status as AdminUserStatus)
      : undefined;
  const all = await listUsersForStaff(query.q);
  const users = statusFilter ? all.filter((u) => u.status === statusFilter) : all;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-500">
            TRUXERA Internal
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Users</h1>
          <p className="mt-1 text-sm text-slate-600">
            {users.length} of {all.length} user{all.length === 1 ? "" : "s"}
          </p>
        </header>

        <Panel title="Search & filter">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Search
              <input name="q" defaultValue={query.q ?? ""} placeholder="Name or email" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Status
              <select name="status" defaultValue={statusFilter ?? ""} className={inputClass}>
                <option value="">All statuses</option>
                {["ACTIVE", "SUSPENDED", "BLOCKED", "REMOVED"].map((s) => (
                  <option key={s} value={s}>{s.toLowerCase()}</option>
                ))}
              </select>
            </label>
            <button className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--nav-active-text)] hover:bg-[var(--primary-hover)]">Apply</button>
            {(query.q || statusFilter) && (
              <Link href="/admin/users" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">Clear</Link>
            )}
          </form>
        </Panel>

        <Panel title="Accounts">
          {users.length === 0 ? (
            <p className="text-sm text-slate-500">No users match.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {users.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link href={`/admin/users/${u.id}`} className="text-sm font-semibold text-indigo-700 hover:underline">
                      {u.name}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {u.email} · {u.organizations.map((o) => `${o.name} (${o.role.toLowerCase()})`).join(", ") || "no organizations"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={tone(u.status)}>{u.status.toLowerCase()}</Badge>
                    <UserStatusActions userId={u.id} status={u.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </main>
  );
}
