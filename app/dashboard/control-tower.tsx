import type { ReactNode } from "react";
import Link from "next/link";
import type { getDashboardData } from "@/src/prisma/dashboard-data";
import {
  summarizeDeliveryRisks,
  type DeliveryRiskAnalysis,
} from "@/src/fleet/delivery-risk";
import {
  Badge,
  buttonPrimaryClass,
  buttonSecondaryClass,
  riskTone,
  statusTone,
  tableCellClass,
  tableClass,
  tableHeadClass,
  tableRowClass,
} from "./ui";

type DashboardData = Awaited<ReturnType<typeof getDashboardData>>;
type DashboardDataWithOrganization = DashboardData & {
  organization: NonNullable<DashboardData["organization"]>;
};
type DashboardMetrics = {
  activeDeliveries: DashboardData["deliveries"];
  activeAssignments: DashboardData["assignments"];
  activeLoads: number;
  activeDrivers: number;
  availableTrucks: number;
  onRouteTrucks: number;
  maintenanceTrucks: number;
  outOfServiceTrucks: number;
  fleetAvailability: number | null;
  deliveryStatusCounts: Record<string, number>;
  activeRiskCounts: Record<"HIGH" | "MEDIUM" | "LOW", number>;
};
type DashboardDelivery = DashboardData["deliveries"][number];
type DashboardAssignment = DashboardData["assignments"][number];

type ControlTowerDashboardProps = {
  data: DashboardDataWithOrganization;
  metrics: DashboardMetrics;
  riskAnalyses: Map<string, DeliveryRiskAnalysis>;
  timeZone: string;
};

function formatLabel(value: string | null | undefined) {
  if (!value) return "Unknown";
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatEta(value: Date | null, timeZone: string) {
  if (!value) return "Not set";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(value);
}

function formatDate(value: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(value);
}

function getDeliveryLabel(delivery: DashboardDelivery) {
  return (
    delivery.reference ??
    `${delivery.load.reference} · Stop ${delivery.stopNumber}`
  );
}

function getDestination(delivery: DashboardDelivery) {
  return (
    delivery.destinationAddress?.trim() ||
    delivery.recipientName ||
    delivery.load.customerName
  );
}

function reviewHref(organizationId: string, loadId: string) {
  return `/dashboard/loads/${encodeURIComponent(loadId)}?organizationId=${encodeURIComponent(organizationId)}`;
}

function dispatchHref(organizationId: string, deliveryId: string) {
  return `/dashboard/dispatch?organizationId=${encodeURIComponent(organizationId)}#delivery-${deliveryId}`;
}

function recoveryStatusText(riskLevel: string | null) {
  if (riskLevel === "LOW") {
    return "Risk: Low — No recovery action required";
  }
  if (riskLevel === "MEDIUM" || riskLevel === "HIGH") {
    return "Review recovery";
  }
  return "Evidence unavailable";
}

function DashboardHeader({
  organizationName,
  organizationId,
}: {
  organizationName: string;
  organizationId: string;
}) {
  const orgQuery = `organizationId=${encodeURIComponent(organizationId)}`;
  return (
    <section className="flex flex-col justify-between gap-5 border-b border-[var(--border)] pb-5 lg:flex-row lg:items-end">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--primary-text)]">
          Fleet Operations Control Tower
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[var(--text)] sm:text-4xl">
          {organizationName}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--text-muted)]">
          See the risk early. Take action first.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text-muted)]">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-[var(--tone-success-text)]"
          />
          Current fleet
        </span>
        <Link
          href={`/dashboard/notifications?${orgQuery}`}
          className={buttonSecondaryClass}
        >
          Notifications
        </Link>
        <Link
          href={`/dashboard/account?${orgQuery}`}
          className={buttonSecondaryClass}
        >
          Account
        </Link>
      </div>
    </section>
  );
}

function KpiCard({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  hint: ReactNode;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
}) {
  const toneBorder = {
    neutral: "border-t-[var(--border-strong)]",
    success: "border-t-[var(--tone-success-text)]",
    warning: "border-t-[var(--tone-warning-text)]",
    danger: "border-t-[var(--tone-danger-text)]",
    info: "border-t-[var(--tone-info-text)]",
  }[tone];
  return (
    <article
      className={`min-w-0 rounded-lg border border-[var(--border)] border-t-2 bg-[var(--surface)] px-4 py-4 shadow-[var(--shadow)] ${toneBorder}`}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {label}
      </p>
      <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums text-[var(--text)]">
        {value}
      </p>
      <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
        {hint}
      </p>
    </article>
  );
}

function FleetHealthCard({
  metrics,
  truckCount,
}: {
  metrics: DashboardMetrics;
  truckCount: number;
}) {
  const health = metrics.fleetAvailability;
  return (
    <article className="min-w-0 rounded-lg border border-[var(--border)] border-t-2 border-t-[var(--tone-success-text)] bg-[var(--surface)] px-4 py-4 shadow-[var(--shadow)]">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        Fleet Health
      </p>
      <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums text-[var(--text)]">
        {health === null ? "No data" : `${health}%`}
      </p>
      {health !== null && (
        <div
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--tone-neutral-bg)]"
          role="presentation"
        >
          <span
            className="block h-full rounded-full bg-[var(--tone-success-text)]"
            style={{ width: `${Math.min(100, Math.max(0, health))}%` }}
          />
        </div>
      )}
      <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
        {truckCount === 0
          ? "No fleet records are available."
          : `${metrics.availableTrucks} available · ${metrics.onRouteTrucks} on route · ${metrics.maintenanceTrucks + metrics.outOfServiceTrucks} need attention`}
      </p>
    </article>
  );
}

function DashboardKpiGrid({
  metrics,
  attentionCount,
  activeRecoveries,
  truckCount,
}: {
  metrics: DashboardMetrics;
  attentionCount: number;
  activeRecoveries: number;
  truckCount: number;
}) {
  return (
    <section aria-label="Fleet operations KPIs" className="mt-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Active Loads"
          value={metrics.activeLoads}
          hint="Loads with at least one open delivery"
          tone="info"
        />
        <KpiCard
          label="At-Risk Deliveries"
          value={attentionCount}
          hint={
            attentionCount === 0
              ? "No medium or high-risk delivery"
              : "Medium or high-risk delivery requiring review"
          }
          tone={attentionCount > 0 ? "danger" : "success"}
        />
        <KpiCard
          label="On-Time Performance"
          value="Unavailable"
          hint="Requires recorded delivery-window and actual-delivery evidence"
          tone="neutral"
        />
        <KpiCard
          label="Active Recoveries"
          value={activeRecoveries}
          hint={
            activeRecoveries === 0
              ? "No active recovery review"
              : "Active deliveries requiring recovery review"
          }
          tone={activeRecoveries > 0 ? "warning" : "success"}
        />
        <FleetHealthCard metrics={metrics} truckCount={truckCount} />
      </div>
    </section>
  );
}

function RiskDeliveryCard({
  delivery,
  analysis,
  assignment,
  organizationId,
  timeZone,
}: {
  delivery: DashboardDelivery;
  analysis: DeliveryRiskAnalysis;
  assignment?: DashboardAssignment;
  organizationId: string;
  timeZone: string;
}) {
  const riskLevel = analysis.riskLevel;
  const isHigh = riskLevel === "HIGH";
  const recommendation = analysis.intervention.recommended;
  const recommendationDetail = analysis.intervention.recommendation;
  const href = reviewHref(organizationId, delivery.loadId);

  return (
    <article
      className={`rounded-lg border border-l-4 bg-[var(--surface)] p-4 shadow-[var(--shadow)] ${
        isHigh
          ? "border-l-[var(--tone-danger-text)]"
          : "border-l-[var(--tone-warning-text)]"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Load {delivery.load.reference} · {getDeliveryLabel(delivery)}
          </p>
          <h3 className="mt-1 break-words text-lg font-semibold text-[var(--text)]">
            {getDestination(delivery)}
          </h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={riskTone(riskLevel)}>
            {riskLevel ? `${formatLabel(riskLevel)} risk` : "Insufficient data"}
          </Badge>
          <Badge tone={statusTone(delivery.status)}>
            {formatLabel(delivery.status)}
          </Badge>
        </div>
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-[var(--text-muted)]">Vehicle</dt>
          <dd className="mt-1 font-medium text-[var(--text)]">
            {assignment?.truck.unitNumber ?? "Unassigned"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--text-muted)]">Driver</dt>
          <dd className="mt-1 font-medium text-[var(--text)]">
            {assignment?.driver.name ?? "Unassigned"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--text-muted)]">ETA</dt>
          <dd className="mt-1 font-medium text-[var(--text)]">
            {formatEta(delivery.eta, timeZone)}
          </dd>
        </div>
      </dl>

      <div className="mt-4 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Why this delivery is at risk
        </p>
        <p className="mt-1 text-sm leading-6 text-[var(--text)]">
          {analysis.reasons[0] ??
            "Review the available operational evidence."}
        </p>
      </div>

      <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--primary-text)]">
            Recommended recovery
          </p>
          <p className="mt-1 text-sm text-[var(--text)]">
            {recommendation
              ? `Truck ${recommendation.truckUnitNumber} · ${recommendation.driverName}${recommendationDetail ? ` · ${recommendationDetail.capacityUtilizationPercent}% capacity utilized` : ""}`
              : "No eligible reassignment is supported by the current evidence."}
          </p>
        </div>
        <Link href={href} className={buttonPrimaryClass}>
          Review recovery
        </Link>
      </div>
    </article>
  );
}

function AtRiskDeliveries({
  activeDeliveries,
  riskAnalyses,
  assignmentByDeliveryId,
  organizationId,
  timeZone,
}: {
  activeDeliveries: DashboardData["deliveries"];
  riskAnalyses: Map<string, DeliveryRiskAnalysis>;
  assignmentByDeliveryId: Map<string, DashboardAssignment>;
  organizationId: string;
  timeZone: string;
}) {
  const attention = activeDeliveries
    .flatMap((delivery) => {
      const analysis = riskAnalyses.get(delivery.id);
      return analysis?.riskLevel === "HIGH" ||
        analysis?.riskLevel === "MEDIUM"
        ? [{ delivery, analysis }]
        : [];
    })
    .sort(
      (left, right) =>
        (left.analysis.riskLevel === "HIGH" ? 0 : 1) -
          (right.analysis.riskLevel === "HIGH" ? 0 : 1) ||
        (left.delivery.eta?.getTime() ?? Number.MAX_SAFE_INTEGER) -
          (right.delivery.eta?.getTime() ?? Number.MAX_SAFE_INTEGER),
    );
  const visible = attention.slice(0, 4);

  return (
    <section aria-labelledby="at-risk-heading" className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--tone-danger-text)]">
            Dispatcher attention
          </p>
          <h2
            id="at-risk-heading"
            className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]"
          >
            At-Risk Deliveries
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            What needs attention right now and why.
          </p>
        </div>
        {attention.length > 0 && (
          <Link
            href={`/dashboard/command-center?organizationId=${encodeURIComponent(organizationId)}`}
            className="text-sm font-semibold text-[var(--primary-text)] hover:underline"
          >
            Open command center
          </Link>
        )}
      </div>

      <div className="mt-4">
        {attention.length === 0 ? (
          <DashboardEmptyState
            title="No active risks"
            description="No active delivery is currently flagged medium or high risk. Continue monitoring the fleet."
            tone="success"
          />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {visible.map(({ delivery, analysis }) => (
              <RiskDeliveryCard
                key={delivery.id}
                delivery={delivery}
                analysis={analysis}
                assignment={assignmentByDeliveryId.get(delivery.id)}
                organizationId={organizationId}
                timeZone={timeZone}
              />
            ))}
          </div>
        )}
      </div>
      {attention.length > visible.length && (
        <p className="mt-3 text-xs text-[var(--text-muted)]">
          {attention.length - visible.length} additional at-risk delivery
          {attention.length - visible.length === 1 ? "" : "ies"} remain in the
          command center.
        </p>
      )}
    </section>
  );
}

function RecoveryRecommendation({
  attention,
  organizationId,
  timeZone,
}: {
  attention: Array<{
    delivery: DashboardDelivery;
    analysis: DeliveryRiskAnalysis;
  }>;
  organizationId: string;
  timeZone: string;
}) {
  const top = attention[0];
  if (!top) {
    return (
      <section
        aria-labelledby="recovery-heading"
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow)]"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--tone-success-text)]">
          TRUXERA RECOMMENDS
        </p>
        <h2
          id="recovery-heading"
          className="mt-2 text-xl font-bold text-[var(--text)]"
        >
          No recovery action
        </h2>
        <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
          No active medium or high-risk delivery currently needs recovery
          review.
        </p>
      </section>
    );
  }

  const { delivery, analysis } = top;
  const recommendation = analysis.intervention.recommended;
  const detail = analysis.intervention.recommendation;
  return (
    <section
      aria-labelledby="recovery-heading"
      className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--primary-text)]">
            TRUXERA RECOMMENDS
          </p>
          <h2
            id="recovery-heading"
            className="mt-2 text-xl font-bold text-[var(--text)]"
          >
            Recovery review for {getDeliveryLabel(delivery)}
          </h2>
        </div>
        <Badge tone={riskTone(analysis.riskLevel)}>
          {formatLabel(analysis.riskLevel)} risk
        </Badge>
      </div>

      <ol className="mt-5 space-y-4">
        <li className="border-l-2 border-[var(--tone-danger-text)] pl-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Risk detected
          </p>
          <p className="mt-1 text-sm text-[var(--text)]">
            {analysis.reasons[0] ??
              "Current operational evidence indicates a risk."}
          </p>
        </li>
        <li className="border-l-2 border-[var(--tone-warning-text)] pl-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Why it matters
          </p>
          <p className="mt-1 text-sm text-[var(--text)]">
            The delivery is currently flagged {formatLabel(analysis.riskLevel)}{" "}
            and needs dispatcher review.
          </p>
        </li>
        <li className="border-l-2 border-[var(--primary)] pl-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Recommended recovery
          </p>
          <p className="mt-1 text-sm font-medium text-[var(--text)]">
            {recommendation
              ? `Truck ${recommendation.truckUnitNumber} · ${recommendation.driverName}`
              : "Review the delivery evidence; no eligible reassignment is supported."}
          </p>
        </li>
        <li className="border-l-2 border-[var(--tone-info-text)] pl-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Expected operational impact
          </p>
          <p className="mt-1 text-sm text-[var(--text)]">
            {detail
              ? `${detail.capacityUtilizationPercent}% estimated capacity utilization for the recommended alternative.`
              : "No impact estimate is stored for this current snapshot."}
          </p>
        </li>
      </ol>

      <div className="mt-5 flex flex-col justify-between gap-3 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-4 py-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Dispatcher action
          </p>
          <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
            TRUXERA recommends an action; the dispatcher remains the final
            decision-maker.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            disabled
            title="Dashboard data is currently read-only"
            className={`${buttonSecondaryClass} cursor-not-allowed opacity-60`}
          >
            Ignore
          </button>
          <Link
            href={dispatchHref(organizationId, delivery.id)}
            className={buttonPrimaryClass}
          >
            Reassign
          </Link>
        </div>
      </div>
      <p className="mt-3 text-xs text-[var(--text-muted)]">
        Snapshot {formatDate(new Date(), timeZone)} · Evidence-backed
        operational analysis
      </p>
    </section>
  );
}

function OperationsTable({
  activeDeliveries,
  riskAnalyses,
  assignmentByDeliveryId,
  organizationId,
  timeZone,
}: {
  activeDeliveries: DashboardData["deliveries"];
  riskAnalyses: Map<string, DeliveryRiskAnalysis>;
  assignmentByDeliveryId: Map<string, DashboardAssignment>;
  organizationId: string;
  timeZone: string;
}) {
  const displayed = [...activeDeliveries]
    .sort((left, right) => {
      const leftRisk = riskAnalyses.get(left.id)?.riskLevel;
      const rightRisk = riskAnalyses.get(right.id)?.riskLevel;
      const riskOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
      const riskDifference =
        (leftRisk ? riskOrder[leftRisk] : 3) -
        (rightRisk ? riskOrder[rightRisk] : 3);
      return (
        riskDifference ||
        (left.eta?.getTime() ?? Number.MAX_SAFE_INTEGER) -
          (right.eta?.getTime() ?? Number.MAX_SAFE_INTEGER)
      );
    })
    .slice(0, 8);

  return (
    <section aria-labelledby="operations-table-heading" className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Live operations
          </p>
          <h2
            id="operations-table-heading"
            className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]"
          >
            Fleet / Load Operations
          </h2>
        </div>
        <Link
          href={`/dashboard/loads?organizationId=${encodeURIComponent(organizationId)}`}
          className="text-sm font-semibold text-[var(--primary-text)] hover:underline"
        >
          View all loads
        </Link>
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow)]">
        {displayed.length === 0 ? (
          <DashboardEmptyState
            title="No loads"
            description="There are no active loads for this organization."
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className={tableClass}>
                <thead>
                  <tr>
                    <th className={`${tableHeadClass} px-4 py-3`}>Load</th>
                    <th className={`${tableHeadClass} px-4 py-3`}>Vehicle</th>
                    <th className={`${tableHeadClass} px-4 py-3`}>Driver</th>
                    <th className={`${tableHeadClass} px-4 py-3`}>
                      Destination
                    </th>
                    <th className={`${tableHeadClass} px-4 py-3`}>ETA</th>
                    <th className={`${tableHeadClass} px-4 py-3`}>Status</th>
                    <th className={`${tableHeadClass} px-4 py-3`}>Risk</th>
                    <th className={`${tableHeadClass} px-4 py-3`}>
                      Recovery status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {displayed.map((delivery) => {
                    const assignment = assignmentByDeliveryId.get(delivery.id);
                    const riskLevel =
                      riskAnalyses.get(delivery.id)?.riskLevel ?? null;
                    return (
                      <tr key={delivery.id} className={tableRowClass}>
                        <td className={`${tableCellClass} px-4 py-3`}>
                          <Link
                            href={reviewHref(
                              organizationId,
                              delivery.loadId,
                            )}
                            className="font-semibold text-[var(--primary-text)] hover:underline"
                          >
                            {getDeliveryLabel(delivery)}
                          </Link>
                          <p className="mt-1 text-xs text-[var(--text-muted)]">
                            Load {delivery.load.reference}
                          </p>
                        </td>
                        <td className={`${tableCellClass} px-4 py-3`}>
                          {assignment?.truck.unitNumber ?? "Unassigned"}
                        </td>
                        <td className={`${tableCellClass} px-4 py-3`}>
                          {assignment?.driver.name ?? "Unassigned"}
                        </td>
                        <td
                          className={`${tableCellClass} max-w-56 px-4 py-3 text-[var(--text-muted)]`}
                        >
                          {getDestination(delivery)}
                        </td>
                        <td className={`${tableCellClass} whitespace-nowrap px-4 py-3`}>
                          {formatEta(delivery.eta, timeZone)}
                        </td>
                        <td className={`${tableCellClass} px-4 py-3`}>
                          <Badge tone={statusTone(delivery.status)}>
                            {formatLabel(delivery.status)}
                          </Badge>
                        </td>
                        <td className={`${tableCellClass} px-4 py-3`}>
                          <Badge tone={riskTone(riskLevel)}>
                            {riskLevel
                              ? formatLabel(riskLevel)
                              : "Insufficient data"}
                          </Badge>
                        </td>
                        <td
                          className={`${tableCellClass} max-w-64 px-4 py-3 text-xs`}
                        >
                          {recoveryStatusText(riskLevel)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-[var(--border)] md:hidden">
              {displayed.map((delivery) => {
                const assignment = assignmentByDeliveryId.get(delivery.id);
                const riskLevel =
                  riskAnalyses.get(delivery.id)?.riskLevel ?? null;
                return (
                  <article key={delivery.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Link
                          href={reviewHref(
                            organizationId,
                            delivery.loadId,
                          )}
                          className="font-semibold text-[var(--primary-text)] hover:underline"
                        >
                          {getDeliveryLabel(delivery)}
                        </Link>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          Load {delivery.load.reference}
                        </p>
                      </div>
                      <Badge tone={riskTone(riskLevel)}>
                        {riskLevel
                          ? formatLabel(riskLevel)
                          : "Insufficient data"}
                      </Badge>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <dt className="text-[var(--text-muted)]">Vehicle</dt>
                        <dd className="mt-1 font-medium text-[var(--text)]">
                          {assignment?.truck.unitNumber ?? "Unassigned"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--text-muted)]">Driver</dt>
                        <dd className="mt-1 font-medium text-[var(--text)]">
                          {assignment?.driver.name ?? "Unassigned"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--text-muted)]">ETA</dt>
                        <dd className="mt-1 font-medium text-[var(--text)]">
                          {formatEta(delivery.eta, timeZone)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--text-muted)]">Status</dt>
                        <dd className="mt-1">
                          <Badge tone={statusTone(delivery.status)}>
                            {formatLabel(delivery.status)}
                          </Badge>
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-3 text-xs leading-5 text-[var(--text-muted)]">
                      {getDestination(delivery)}
                    </p>
                    <p className="mt-2 text-xs font-medium text-[var(--text)]">
                      {recoveryStatusText(riskLevel)}
                    </p>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function InsightCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <article className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow)]">
      <h3 className="text-sm font-semibold text-[var(--text)]">{title}</h3>
      <div className="mt-3">{children}</div>
    </article>
  );
}

function OperationalInsights({
  metrics,
  activeRiskSummary,
  organizationId,
}: {
  metrics: DashboardMetrics;
  activeRiskSummary: ReturnType<typeof summarizeDeliveryRisks>;
  organizationId: string;
}) {
  const deliveryStatusEntries = Object.entries(metrics.deliveryStatusCounts);
  const deliveryStatusTotal = deliveryStatusEntries.reduce(
    (sum, [, count]) => sum + count,
    0,
  );
  const statusColor = (status: string) => {
    if (status === "DELIVERED") return "bg-[var(--tone-success-text)]";
    if (status === "FAILED") return "bg-[var(--tone-danger-text)]";
    if (status === "IN_TRANSIT" || status === "PICKED_UP") {
      return "bg-[var(--tone-info-text)]";
    }
    return "bg-[var(--tone-neutral-text)]";
  };

  return (
    <section aria-labelledby="insights-heading" className="mt-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
          Operational insights
        </p>
        <h2
          id="insights-heading"
          className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]"
        >
          Fleet Signals
        </h2>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <InsightCard title="Delivery performance">
          <p className="text-2xl font-bold text-[var(--text)]">
            {metrics.deliveryStatusCounts.DELIVERED}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Delivered records
          </p>
          <p className="mt-3 text-xs leading-5 text-[var(--text-muted)]">
            On-time performance unavailable without delivery-window and actual
            delivery evidence.
          </p>
        </InsightCard>

        <InsightCard title="Risk distribution">
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-[var(--text-muted)]">High</dt>
              <dd className="mt-1 text-lg font-bold text-[var(--tone-danger-text)]">
                {activeRiskSummary.HIGH}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Medium</dt>
              <dd className="mt-1 text-lg font-bold text-[var(--tone-warning-text)]">
                {activeRiskSummary.MEDIUM}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Low</dt>
              <dd className="mt-1 text-lg font-bold text-[var(--tone-success-text)]">
                {activeRiskSummary.LOW}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Insufficient</dt>
              <dd className="mt-1 text-lg font-bold text-[var(--text)]">
                {activeRiskSummary.insufficientData}
              </dd>
            </div>
          </dl>
        </InsightCard>

        <InsightCard title="Recovery activity">
          <p className="text-2xl font-bold text-[var(--text)]">
            {activeRiskSummary.requiringIntervention}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Active deliveries requiring review
          </p>
          <p className="mt-3 text-xs leading-5 text-[var(--text-muted)]">
            {activeRiskSummary.withEligibleReassignment} eligible reassignment
            {activeRiskSummary.withEligibleReassignment === 1 ? "" : "s"} in
            the current evidence.
          </p>
        </InsightCard>

        <InsightCard title="Fleet status">
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-[var(--text-muted)]">Available</dt>
              <dd className="font-semibold text-[var(--tone-success-text)]">
                {metrics.availableTrucks}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-muted)]">On route</dt>
              <dd className="font-semibold text-[var(--tone-info-text)]">
                {metrics.onRouteTrucks}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-muted)]">Maintenance / out</dt>
              <dd className="font-semibold text-[var(--tone-warning-text)]">
                {metrics.maintenanceTrucks + metrics.outOfServiceTrucks}
              </dd>
            </div>
          </dl>
        </InsightCard>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <article className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow)]">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[var(--text)]">
              Delivery status
            </h3>
            <span className="text-xs text-[var(--text-muted)]">
              {deliveryStatusTotal} total
            </span>
          </div>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-[var(--tone-neutral-bg)]">
            {deliveryStatusEntries.map(([status, count]) => (
              <span
                key={status}
                className={statusColor(status)}
                style={{
                  width:
                    deliveryStatusTotal > 0
                      ? `${(count / deliveryStatusTotal) * 100}%`
                      : "0%",
                }}
                title={`${formatLabel(status)}: ${count}`}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-[var(--text-muted)]">
            {deliveryStatusEntries.map(([status, count]) => (
              <span key={status}>
                {formatLabel(status)}{" "}
                <strong className="text-[var(--text)]">{count}</strong>
              </span>
            ))}
          </div>
        </article>

        <article className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow)]">
          <h3 className="text-sm font-semibold text-[var(--text)]">
            Integration data
          </h3>
          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            No integration data is included in this dashboard snapshot.
          </p>
          <Link
            href={`/dashboard/settings?organizationId=${encodeURIComponent(organizationId)}`}
            className="mt-3 inline-block text-sm font-semibold text-[var(--primary-text)] hover:underline"
          >
            Review integrations
          </Link>
        </article>
      </div>
    </section>
  );
}

export function DashboardEmptyState({
  title,
  description,
  tone = "neutral",
}: {
  title: string;
  description: string;
  tone?: "neutral" | "success";
}) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-5 py-10 text-center">
      <span
        aria-hidden="true"
        className={`mx-auto block h-2.5 w-2.5 rounded-full ${
          tone === "success"
            ? "bg-[var(--tone-success-text)]"
            : "bg-[var(--tone-neutral-text)]"
        }`}
      />
      <h3 className="mt-3 text-base font-semibold text-[var(--text)]">
        {title}
      </h3>
      <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[var(--text-muted)]">
        {description}
      </p>
    </div>
  );
}

export function DashboardLoadingState() {
  return (
    <main className="min-h-screen bg-background">
      <div
        role="status"
        aria-label="Loading fleet operations control tower"
        className="mx-auto max-w-[1680px] animate-pulse px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
      >
        <div className="h-3 w-48 rounded bg-[var(--border)]" />
        <div className="mt-3 h-9 w-72 rounded bg-[var(--border)]" />
        <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="h-32 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
            />
          ))}
        </div>
        <div className="mt-8 h-72 rounded-lg border border-[var(--border)] bg-[var(--surface)]" />
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <div className="h-64 rounded-lg border border-[var(--border)] bg-[var(--surface)]" />
          <div className="h-64 rounded-lg border border-[var(--border)] bg-[var(--surface)]" />
        </div>
      </div>
    </main>
  );
}

export default function ControlTowerDashboard({
  data,
  metrics,
  riskAnalyses,
  timeZone,
}: ControlTowerDashboardProps) {
  const organizationId = data.organization.id;
  const assignmentByDeliveryId = new Map(
    data.assignments.map((assignment) => [assignment.deliveryId, assignment]),
  );
  const activeRiskSummary = summarizeDeliveryRisks(
    metrics.activeDeliveries.flatMap((delivery) => {
      const analysis = riskAnalyses.get(delivery.id);
      return analysis ? [analysis] : [];
    }),
  );
  activeRiskSummary.insufficientData += metrics.activeDeliveries.filter(
    (delivery) => !riskAnalyses.has(delivery.id),
  ).length;
  const attention = metrics.activeDeliveries
    .flatMap((delivery) => {
      const analysis = riskAnalyses.get(delivery.id);
      return analysis?.riskLevel === "HIGH" ||
        analysis?.riskLevel === "MEDIUM"
        ? [{ delivery, analysis }]
        : [];
    })
    .sort(
      (left, right) =>
        (left.analysis.riskLevel === "HIGH" ? 0 : 1) -
          (right.analysis.riskLevel === "HIGH" ? 0 : 1) ||
        (left.delivery.eta?.getTime() ?? Number.MAX_SAFE_INTEGER) -
          (right.delivery.eta?.getTime() ?? Number.MAX_SAFE_INTEGER),
    );

  return (
    <>
      <div id="truxera-mobile-navstrip" className="mb-2 sm:mb-4 xl:hidden" />
      <DashboardHeader
        organizationName={data.organization.name}
        organizationId={organizationId}
      />
      <DashboardKpiGrid
        metrics={metrics}
        attentionCount={attention.length}
        activeRecoveries={activeRiskSummary.requiringIntervention}
        truckCount={data.trucks.length}
      />
      <AtRiskDeliveries
        activeDeliveries={metrics.activeDeliveries}
        riskAnalyses={riskAnalyses}
        assignmentByDeliveryId={assignmentByDeliveryId}
        organizationId={organizationId}
        timeZone={timeZone}
      />
      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(20rem,0.65fr)]">
        <RecoveryRecommendation
          attention={attention}
          organizationId={organizationId}
          timeZone={timeZone}
        />
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow)]">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Control tower status
          </p>
          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            Risk is evidence-backed and deterministic. TRUXERA recommends
            actions, but the dispatcher remains the final decision-maker.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Badge tone="info">{metrics.activeDeliveries.length} active</Badge>
            <Badge tone="warning">
              {activeRiskSummary.requiringIntervention} review
            </Badge>
          </div>
        </div>
      </div>
      <OperationsTable
        activeDeliveries={metrics.activeDeliveries}
        riskAnalyses={riskAnalyses}
        assignmentByDeliveryId={assignmentByDeliveryId}
        organizationId={organizationId}
        timeZone={timeZone}
      />
      <OperationalInsights
        metrics={metrics}
        activeRiskSummary={activeRiskSummary}
        organizationId={organizationId}
      />
    </>
  );
}
