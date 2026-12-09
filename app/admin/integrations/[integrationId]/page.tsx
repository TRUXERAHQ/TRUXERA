import { Suspense } from "react";
import { notFound } from "next/navigation";
import { isUuid } from "@/src/trucks/truck-policy";
import { requireTruxeraStaff } from "@/src/auth/require-truxera-staff";
import { getIntegrationDetailForStaff } from "@/src/prisma/integration-data";
import { Badge, Panel } from "@/app/dashboard/ui";
import type { BadgeTone } from "@/app/dashboard/ui";

type Props = {
  params: Promise<{ integrationId: string }>;
};

function formatRole(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatDateTime(value: string | null) {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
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

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="shrink-0 text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="min-w-0 break-words text-sm font-medium text-slate-800">
        {children}
      </dd>
    </div>
  );
}

function FieldGrid({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-3">{children}</dl>;
}

export default function AdminIntegrationDetailPage({ params }: Props) {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-600">
          Loading integration detail…
        </main>
      }
    >
      <AdminIntegrationDetailContent params={params} />
    </Suspense>
  );
}

async function AdminIntegrationDetailContent({ params }: Props) {
  await requireTruxeraStaff();
  const { integrationId } = await params;
  if (!isUuid(integrationId)) notFound();

  const detail = await getIntegrationDetailForStaff(integrationId);
  if (!detail) notFound();

  const { integration, organization, credential, config, syncRuns, events } =
    detail;
  const configEntries = Object.entries(config);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-slate-500">
            TRUXERA Internal — Read-only
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            {integration.displayName} integration
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {organization.name}{" "}
            <span className="text-slate-400">({organization.slug})</span>
          </p>
        </header>

        <Panel title="Integration">
          <FieldGrid>
            <Row label="Provider">
              {integration.providerKey} · {formatRole(integration.type)}
            </Row>
            <Row label="Status">
              <Badge tone={statusTone(integration.status)}>
                {formatRole(integration.status)}
              </Badge>{" "}
              <Badge tone={healthTone(integration.health)}>
                Sync health: {formatRole(integration.health)}
              </Badge>
            </Row>
            <Row label="Auth kind">{formatRole(integration.authKind)}</Row>
            <Row label="Created">{formatDateTime(integration.createdAt)}</Row>
            <Row label="Updated">{formatDateTime(integration.updatedAt)}</Row>
          </FieldGrid>
        </Panel>

        <Panel title="Synchronization">
          <FieldGrid>
            <Row label="Last successful sync">
              {formatDateTime(integration.lastSuccessfulSyncAt)}
            </Row>
            <Row label="Last sync attempt">
              {formatDateTime(integration.lastSyncAt)}
            </Row>
            <Row label="Expected interval">
              {integration.expectedSyncIntervalMinutes !== null
                ? `Every ${integration.expectedSyncIntervalMinutes} minutes`
                : "Not scheduled"}
            </Row>
            <Row label="Consecutive failures">
              {integration.consecutiveFailures}
            </Row>
            <Row label="Records">
              {integration.recordsProcessed} processed
              {integration.recordsFailed > 0
                ? ` · ${integration.recordsFailed} failed`
                : ""}
              {integration.linkedRecords > 0
                ? ` · ${integration.linkedRecords} operational records linked`
                : ""}
            </Row>
            {integration.lastSyncError && (
              <Row label="Last sync error">
                <span className="text-rose-700">{integration.lastSyncError}</span>
              </Row>
            )}
          </FieldGrid>
        </Panel>

        <Panel title="Configuration">
          {configEntries.length > 0 ? (
            <FieldGrid>
              {configEntries.map(([key, value]) => (
                <Row key={key} label={formatRole(key)}>
                  {String(value)}
                </Row>
              ))}
            </FieldGrid>
          ) : (
            <p className="text-sm text-slate-500">
              No non-secret configuration stored.
            </p>
          )}
        </Panel>

        <Panel title="Credential">
          {credential ? (
            <FieldGrid>
              <Row label="Hint">
                {credential.hint ?? "Not available"}
              </Row>
              <Row label="Expires">
                {formatDateTime(credential.expiresAt)}
              </Row>
              <Row label="Revoked">
                {credential.revokedAt
                  ? formatDateTime(credential.revokedAt)
                  : "No"}
              </Row>
            </FieldGrid>
          ) : (
            <p className="text-sm text-slate-500">No credential stored.</p>
          )}
        </Panel>

        <Panel
          title="Recent sync runs"
          description="Latest 10 runs, newest first."
        >
          {syncRuns.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {syncRuns.map((run) => (
                <li key={run.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={
                        run.status === "SUCCEEDED"
                          ? "success"
                          : run.status === "FAILED"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {formatRole(run.status)}
                    </Badge>
                    <span className="text-xs text-slate-500">
                      {formatRole(run.trigger)} ·{" "}
                      {formatDateTime(run.startedAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {run.recordsSeen} seen · {run.recordsCreated} created ·{" "}
                    {run.recordsUpdated} updated · {run.recordsFailed} failed
                  </p>
                  {run.errorSummary && (
                    <p className="mt-1 text-xs text-rose-700">
                      {run.errorSummary}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No sync runs recorded.</p>
          )}
        </Panel>

        <Panel title="Recent events" description="Latest 20 events.">
          {events.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {events.map((event) => (
                <li key={event.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral">{formatRole(event.kind)}</Badge>
                    <span className="text-xs text-slate-500">
                      {formatDateTime(event.createdAt)}
                    </span>
                  </div>
                  {event.message && (
                    <p className="mt-1 text-sm text-slate-700">
                      {event.message}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No events recorded.</p>
          )}
        </Panel>
      </div>
    </main>
  );
}
