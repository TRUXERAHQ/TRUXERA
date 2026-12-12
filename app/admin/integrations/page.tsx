import { Suspense } from "react";
import Link from "next/link";
import { requireTruxeraStaff } from "@/src/auth/require-truxera-staff";
import { listIntegrationsForStaff } from "@/src/prisma/integration-data";
import { filterStaffIntegrations } from "@/src/integrations/staff-view";
import { Badge, Panel } from "@/app/dashboard/ui";
import type { BadgeTone } from "@/app/dashboard/ui";

type Props = {
  searchParams: Promise<{
    organizationId?: string;
    providerKey?: string;
    status?: string;
    health?: string;
  }>;
};

function formatRole(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatDateTime(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function statusTone(status: string): BadgeTone {
  if (status === "CONNECTED") return "success";
  if (status === "ERROR") return "danger";
  if (status === "DEGRADED" || status === "SYNCING" || status === "CONNECTING")
    return "warning";
  return "neutral";
}

function healthTone(health: string): BadgeTone {
  if (health === "HEALTHY") return "success";
  if (health === "ERROR") return "danger";
  if (health === "DEGRADED") return "warning";
  return "neutral";
}

function uniqueSorted(values: string[]) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

const selectClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500";

export default function AdminIntegrationsPage({ searchParams }: Props) {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-600">
          Loading integrations…
        </main>
      }
    >
      <AdminIntegrationsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminIntegrationsContent({ searchParams }: Props) {
  await requireTruxeraStaff();
  const query = await searchParams;
  const items = await listIntegrationsForStaff();
  const filtered = filterStaffIntegrations(items, {
    organizationId: query.organizationId,
    providerKey: query.providerKey,
    status: query.status,
    health: query.health,
  });

  const organizations = uniqueSorted(items.map((i) => i.organization.id)).map(
    (id) => ({ id, name: items.find((i) => i.organization.id === id)!.organization.name }),
  );
  const providers = uniqueSorted(items.map((i) => i.providerKey));
  const statuses = uniqueSorted(items.map((i) => i.status));
  const healths = uniqueSorted(items.map((i) => i.health));

  const hasFilters = Boolean(
    query.organizationId || query.providerKey || query.status || query.health,
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-500">
            TRUXERA Internal — Read-only
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            Integrations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {filtered.length} of {items.length} integrations across all
            organizations.
          </p>
        </header>

        <Panel title="Filters">
          <form
            method="get"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          >
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Organization
              <select
                name="organizationId"
                defaultValue={query.organizationId ?? ""}
                className={selectClass}
              >
                <option value="">All organizations</option>
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Provider
              <select
                name="providerKey"
                defaultValue={query.providerKey ?? ""}
                className={selectClass}
              >
                <option value="">All providers</option>
                {providers.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Status
              <select
                name="status"
                defaultValue={query.status ?? ""}
                className={selectClass}
              >
                <option value="">All statuses</option>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {formatRole(s)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Health
              <select
                name="health"
                defaultValue={query.health ?? ""}
                className={selectClass}
              >
                <option value="">All health</option>
                {healths.map((h) => (
                  <option key={h} value={h}>
                    {formatRole(h)}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--nav-active-text)] hover:bg-[var(--primary-hover)]"
              >
                Apply
              </button>
              {hasFilters && (
                <Link
                  href="/admin/integrations"
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Clear
                </Link>
              )}
            </div>
          </form>
        </Panel>

        <Panel title="All integrations">
          {filtered.length === 0 ? (
            <p className="text-sm text-slate-500">
              {items.length === 0
                ? "No integrations exist yet."
                : "No integrations match the selected filters."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[64rem] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-2 font-medium">Organization</th>
                    <th className="px-3 py-2 font-medium">Integration</th>
                    <th className="px-3 py-2 font-medium">Provider</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Health</th>
                    <th className="px-3 py-2 font-medium">Auth</th>
                    <th className="px-3 py-2 font-medium">Created</th>
                    <th className="px-3 py-2 font-medium">Updated</th>
                    <th className="px-3 py-2 font-medium">Last success</th>
                    <th className="px-3 py-2 font-medium">Last attempt</th>
                    <th className="px-3 py-2 font-medium">Interval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((item) => (
                    <tr key={item.id} className="align-top hover:bg-slate-50">
                      <td className="px-3 py-3">
                        <p className="font-medium text-slate-800">
                          {item.organization.name}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <Link
                          href={`/admin/integrations/${item.id}`}
                          className="font-medium text-indigo-700 hover:underline"
                        >
                          {item.displayName}
                        </Link>
                        <p className="font-mono text-xs text-slate-500">
                          {item.id.slice(0, 8)}…
                        </p>
                      </td>
                      <td className="px-3 py-3">{item.providerKey}</td>
                      <td className="px-3 py-3 text-slate-600">
                        {formatRole(item.type)}
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={statusTone(item.status)}>
                          {formatRole(item.status)}
                        </Badge>
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={healthTone(item.health)}>
                          {formatRole(item.health)}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {formatRole(item.authKind)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                        {formatDateTime(item.createdAt)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                        {formatDateTime(item.updatedAt)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                        {formatDateTime(item.lastSuccessfulSyncAt)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                        {formatDateTime(item.lastSyncAt)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                        {item.expectedSyncIntervalMinutes !== null
                          ? `${item.expectedSyncIntervalMinutes}m`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </main>
  );
}
