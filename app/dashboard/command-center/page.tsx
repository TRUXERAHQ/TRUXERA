import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import TruckShell from "../trucks/truck-shell";
import {
  getOperationsPageContext,
  organizationQuery,
  type OperationsSearchParams,
} from "../operations-page-data";
import { getDispatchBoardForOrganization } from "@/src/prisma/operations-data";
import { getConnectedSignalsOverview } from "@/src/prisma/connected-signals";
import { getVehicleMotionForOrganization } from "@/src/prisma/vehicle-signals-data";
import type { ConnectedRecordState } from "@/src/integrations/connected-signals";
import { analyzeDeliveryRisksForOrganization } from "@/src/fleet/delivery-risk";
import {
  buildOperationalSignals,
  operationalSignalCategory,
  OPERATIONAL_SIGNALS_ACTIVE_STATUSES,
  type OperationalSignalCategory,
} from "@/src/fleet/operational-signals";
import {
  buildCommandCenter,
  parseCommandCenterFilters,
} from "@/src/dashboard/command-center";
import { deliveryStatuses } from "@/src/fleet/delivery-lifecycle";
import {
  Badge,
  EmptyState,
  Notice,
  PageHeader,
  Panel,
  Stat,
  StatGrid,
  buttonPrimaryClass,
  buttonSecondaryClass,
  inputClass,
  labelClass,
  riskTone,
  statusTone,
} from "../ui";

type SearchParams = OperationsSearchParams & {
  q?: string | string[];
  risk?: string | string[];
  status?: string | string[];
  assignmentState?: string | string[];
  truckId?: string | string[];
  driverId?: string | string[];
  loadId?: string | string[];
  attention?: string | string[];
  signal?: string | string[];
};

const SIGNAL_FILTERS: Array<{
  value: string;
  label: string;
  categories: OperationalSignalCategory[];
}> = [
  { value: "moving", label: "Moving", categories: ["MOVING"] },
  { value: "stationary", label: "Stationary", categories: ["STATIONARY"] },
  { value: "extended-stop", label: "Extended stop", categories: ["EXTENDED_STOP"] },
  { value: "no-assignment", label: "No active assignment", categories: ["NO_ACTIVE_ASSIGNMENT"] },
  { value: "no-data", label: "No signal data", categories: ["NO_SIGNAL_DATA"] },
];

function firstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

type Props = { searchParams: Promise<SearchParams> };

function formatLabel(value: string) {
  return value.toLowerCase().replaceAll("_", " ");
}

function formatEventLabel(event: {
  type: string;
  toStatus: string | null;
  note: string | null;
}) {
  if (event.type === "ASSIGNMENT_CHANGED") {
    if (event.note?.toLowerCase().startsWith("reassigned from ")) {
      return "Reassignment";
    }
    if (event.note?.toLowerCase().startsWith("assigned to ")) {
      return "Assignment created";
    }
    return "Assignment changed";
  }
  if (event.type === "STATUS_CHANGED" && event.toStatus) {
    if (event.toStatus === "DELIVERED") return "Delivery completed";
    if (event.toStatus === "FAILED") return "Delivery failed";
    if (event.toStatus === "CANCELLED") return "Delivery cancelled";
    return `Status changed to ${formatLabel(event.toStatus)}`;
  }
  return formatLabel(event.type);
}

function dateLabel(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(date);
}

function connectedBadge(state: ConnectedRecordState | null) {
  if (!state) {
    return { label: "Manual", tone: "neutral" as const };
  }
  if (
    state.freshness === "DISCONNECTED" ||
    state.freshness === "SYNC_FAILED" ||
    state.quality === "SOURCE_UNAVAILABLE"
  ) {
    return { label: "Connected · Sync issue", tone: "danger" as const };
  }
  if (
    state.freshness === "STALE" ||
    state.quality === "SOURCE_STALE"
  ) {
    return { label: "Connected · Stale", tone: "warning" as const };
  }
  return { label: "Connected · Fresh", tone: "info" as const };
}

function connectedSourceLine(
  state: ConnectedRecordState,
  timezone: string,
) {
  const parts = [`Data source: ${state.sourceName}`];
  if (state.lastSyncedAt) {
    parts.push(
      `Last synced ${dateLabel(new Date(state.lastSyncedAt), timezone)}`,
    );
  } else {
    parts.push("No successful sync yet");
  }
  if (state.intervalAssumed) parts.push("default sync interval");
  return parts.join(" · ");
}

export default function CommandCenterPage({ searchParams }: Props) {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-background p-8 text-slate-600">
          Loading command center...
        </main>
      }
    >
      <CommandCenterContent searchParams={searchParams} />
    </Suspense>
  );
}

async function CommandCenterContent({ searchParams }: Props) {
  const params = await searchParams;
  const context = await getOperationsPageContext(params);
  const board = await getDispatchBoardForOrganization(
    context.userId,
    context.organization.id,
  );
  if (!board) notFound();

  const organizationId = context.organization.id;
  const analyzedAt = new Date();
  const signals = await getConnectedSignalsOverview(
    context.userId,
    organizationId,
    analyzedAt,
  );
  const filters = parseCommandCenterFilters(params);
  const activeAssignments = board.assignments.filter(
    (assignment) => assignment.endedAt === null,
  );
  const vehicleMotion = await getVehicleMotionForOrganization(
    context.userId,
    organizationId,
    activeAssignments.map((assignment) => assignment.truckId),
    analyzedAt,
  );
  const riskAssignments = board.assignments.flatMap((assignment) =>
    assignment.delivery
      ? [{
          id: assignment.id,
          organizationId: assignment.organizationId,
          deliveryId: assignment.deliveryId,
          truckId: assignment.truckId,
          driverId: assignment.driverId,
          endedAt: assignment.endedAt,
          endReason: assignment.endReason,
          truck: assignment.truck,
          driver: assignment.driver,
          delivery: {
            organizationId: assignment.delivery.organizationId,
            loadId: assignment.delivery.loadId,
          },
        }]
      : [],
  );
  const analyses = analyzeDeliveryRisksForOrganization({
    organizationId,
    analyzedAt,
    deliveries: board.deliveries.map((delivery) => ({
      ...delivery,
      load: {
        weightKg: delivery.load.weightKg,
        requiredVehicleType: delivery.load.requiredVehicleType,
      },
    })),
    trucks: board.trucks.map((truck) => ({
      id: truck.id,
      organizationId: truck.organizationId,
      unitNumber: truck.unitNumber,
      status: truck.status,
      deactivatedAt: truck.deactivatedAt,
      capacityKg: truck.capacityKg === null ? null : Number(truck.capacityKg),
      vehicleType: truck.vehicleType,
    })),
    drivers: board.drivers.map((driver) => ({
      id: driver.id,
      organizationId: driver.organizationId,
      name: driver.name,
      status: driver.status,
    })),
    assignments: riskAssignments,
    events: board.events,
    vehicleMotionByTruckId: vehicleMotion ?? undefined,
  }).map(({ deliveryId, analysis }) => ({
    organizationId,
    deliveryId,
    analysis,
  }));
  const result = buildCommandCenter({
    organizationId,
    now: analyzedAt,
    filters,
    deliveries: board.deliveries,
    assignments: activeAssignments.flatMap((assignment) =>
      assignment.delivery
        ? [{
            id: assignment.id,
            organizationId: assignment.organizationId,
            deliveryId: assignment.deliveryId,
            endedAt: assignment.endedAt,
            truck: assignment.truck,
            driver: assignment.driver,
            delivery: { organizationId: assignment.delivery.organizationId },
          }]
        : [],
    ),
    events: board.events,
    analyses,
    connectedStates: signals?.records ?? {},
  });
  const loads = Array.from(
    new Map(
      board.deliveries.map((delivery) => [
        delivery.loadId,
        { id: delivery.loadId, reference: delivery.load.reference },
      ]),
    ).values(),
  ).sort((left, right) => left.reference.localeCompare(right.reference));

  // Operational overview counts are computed over ALL deliveries (before
  // list filters) so the snapshot always answers "what is happening right
  // now". Risk distribution reuses the same analyzed results that feed the
  // item cards — signals and risk stay separate concepts.
  const assignmentByDeliveryForSignals = new Map(
    activeAssignments.map((assignment) => [assignment.deliveryId, assignment]),
  );
  const signalByDeliveryId = new Map(
    board.deliveries.map((delivery) => {
      const assignment = assignmentByDeliveryForSignals.get(delivery.id);
      return [
        delivery.id,
        assignment || OPERATIONAL_SIGNALS_ACTIVE_STATUSES.has(delivery.status)
          ? buildOperationalSignals({
              hasActiveAssignment: assignment !== undefined,
              motion: assignment
                ? vehicleMotion?.[assignment.truckId]
                : null,
              now: analyzedAt,
            })
          : null,
      ] as const;
    }),
  );
  const riskCounts = { high: 0, medium: 0, low: 0, insufficient: 0 };
  for (const { analysis } of analyses) {
    if (analysis.riskLevel === "HIGH") riskCounts.high += 1;
    else if (analysis.riskLevel === "MEDIUM") riskCounts.medium += 1;
    else if (analysis.riskLevel === "LOW") riskCounts.low += 1;
    else riskCounts.insufficient += 1;
  }
  const riskTotal = analyses.length;
  const riskCards = [
    {
      key: "HIGH",
      label: "High risk",
      count: riskCounts.high,
      idle: "border-rose-200 bg-rose-50/60 text-rose-900 hover:border-rose-300",
      active: "border-rose-500 bg-rose-50 ring-2 ring-rose-200",
      dot: "bg-rose-500",
    },
    {
      key: "MEDIUM",
      label: "Medium risk",
      count: riskCounts.medium,
      idle: "border-amber-200 bg-amber-50/60 text-amber-900 hover:border-amber-300",
      active: "border-amber-500 bg-amber-50 ring-2 ring-amber-200",
      dot: "bg-amber-400",
    },
    {
      key: "LOW",
      label: "Low risk",
      count: riskCounts.low,
      idle: "border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:border-emerald-300",
      active: "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200",
      dot: "bg-emerald-500",
    },
    {
      key: "INSUFFICIENT_DATA",
      label: "Insufficient data",
      count: riskCounts.insufficient,
      idle: "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300",
      active: "border-slate-400 bg-slate-100 ring-2 ring-slate-200",
      dot: "bg-slate-300",
    },
  ];
  const activeRiskFilter = filters.risk !== "ANY" ? filters.risk : null;
  const overviewHref = (extra: Record<string, string>) => {
    const paramsNext = new URLSearchParams({ organizationId: organizationId });
    const signalValue = activeSignalFilter?.value ?? firstParam(params.signal);
    const riskValue = activeRiskFilter ?? firstParam(params.risk);
    if (!("signal" in extra) && signalValue) paramsNext.set("signal", signalValue);
    if (!("risk" in extra) && riskValue) paramsNext.set("risk", riskValue);
    for (const [key, value] of Object.entries(extra)) {
      if (value) paramsNext.set(key, value);
    }
    return `/dashboard/command-center?${paramsNext.toString()}`;
  };
  const signalCounts = new Map<OperationalSignalCategory, number>();
  for (const view of signalByDeliveryId.values()) {
    if (!view) continue;
    const category = operationalSignalCategory(view);
    signalCounts.set(category, (signalCounts.get(category) ?? 0) + 1);
  }
  const activeSignalFilter = SIGNAL_FILTERS.find(
    (filter) => filter.value === firstParam(params.signal),
  );
  const visibleItems = activeSignalFilter
    ? result.items.filter((item) => {
        const view = signalByDeliveryId.get(item.deliveryId);
        if (!view) return false;
        return activeSignalFilter.categories.includes(
          operationalSignalCategory(view),
        );
      })
    : result.items;

  return (
    <TruckShell
      organizations={context.organizations}
      organization={context.organization}
      activeSection="command-center"
    >
      <PageHeader
        eyebrow="Fleet operations"
        title="Dispatcher Command Center"
        description="Prioritized operational issues and actions across your fleet."
        meta="Risk is deterministic and evidence-backed; it is not an AI or ETA prediction."
      />

      <section aria-label="Operational summary" className="mt-6">
        <StatGrid columns="lg:grid-cols-5">
          <Stat
            label="Requires attention"
            value={result.summary.requiresAttention}
            tone={result.summary.requiresAttention > 0 ? "danger" : "default"}
          />
          <Stat
            label="High risk"
            value={result.summary.highRisk}
            tone={result.summary.highRisk > 0 ? "danger" : "default"}
          />
          <Stat
            label="Medium risk"
            value={result.summary.mediumRisk}
            tone={result.summary.mediumRisk > 0 ? "warning" : "default"}
          />
          <Stat
            label="Active assignments"
            value={result.summary.activeAssignments}
            tone="info"
          />
          <Stat label="Open deliveries" value={result.summary.openDeliveries} />
        </StatGrid>
      </section>

      <Panel
        title="Operational overview"
        description="Fleet-wide snapshot across all deliveries. Risk levels and operational signals are separate concepts — telemetry observations never change a risk level."
        className="mt-6"
      >
        {riskTotal === 0 ? (
          <p className="text-sm text-slate-500">
            No deliveries to summarize yet.
          </p>
        ) : (
          <>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Risk · {riskTotal} deliveries
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {riskCards.map((card) => {
                  const active = activeRiskFilter === card.key;
                  return (
                    <Link
                      key={card.key}
                      href={overviewHref({
                        risk: active ? "" : card.key,
                      })}
                      aria-current={active ? "true" : undefined}
                      className={`rounded-lg border px-3 py-2.5 transition-colors ${
                        active ? card.active : card.idle
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
                        <span
                          aria-hidden="true"
                          className={`inline-block h-2 w-2 rounded-full ${card.dot}`}
                        />
                        {card.label}
                      </span>
                      <span className="mt-1 block text-2xl font-bold leading-7">
                        {card.count}
                      </span>
                      <span className="block text-[11px] opacity-70">
                        deliveries · click to filter
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Operational signals
              </p>
              {signalCounts.size === 0 ? (
                <p className="mt-2 text-sm text-slate-500">
                  No active deliveries with an assigned vehicle or in-flight
                  status.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {SIGNAL_FILTERS.map((filter) => {
                    const count = filter.categories.reduce(
                      (total, category) =>
                        total + (signalCounts.get(category) ?? 0),
                      0,
                    );
                    const active = activeSignalFilter?.value === filter.value;
                    return (
                      <Link
                        key={filter.value}
                        href={overviewHref({
                          signal: active ? "" : filter.value,
                        })}
                        aria-current={active ? "true" : undefined}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                          active
                            ? "border-teal-500 bg-teal-50 text-teal-900"
                            : "border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:bg-teal-50/50"
                        }`}
                      >
                        {filter.label}
                        <span
                          className={`rounded-full px-1.5 text-xs font-semibold ${
                            count > 0
                              ? "bg-teal-100 text-teal-900"
                              : "bg-slate-100 text-slate-400"
                          }`}
                        >
                          {count}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
        {(activeSignalFilter || activeRiskFilter) && (
          <p className="mt-3 text-xs text-slate-500">
            {visibleItems.length} of {result.items.length} items match the
            active overview filters.{" "}
            <Link
              href={`/dashboard/command-center?${organizationQuery(organizationId)}`}
              className="font-medium text-teal-700 hover:underline"
            >
              Clear overview filters
            </Link>
          </p>
        )}
      </Panel>

      <Panel title="Filter operational work" className="mt-6">
        <form
          action="/dashboard/command-center"
          method="get"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input
            type="hidden"
            name="organizationId"
            value={organizationId}
          />
          <label className={labelClass}>
            Search delivery, load, or customer
            <input
              name="q"
              defaultValue={filters.query}
              maxLength={100}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            Risk
            <select
              name="risk"
              defaultValue={filters.risk}
              className={inputClass}
            >
              <option value="ANY">Any risk</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
              <option value="INSUFFICIENT_DATA">Insufficient data</option>
            </select>
          </label>
          <label className={labelClass}>
            Delivery status
            <select
              name="status"
              defaultValue={filters.status}
              className={inputClass}
            >
              <option value="ANY">Any status</option>
              {deliveryStatuses.map((status) => (
                <option key={status} value={status}>
                  {formatLabel(status)}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Assignment
            <select
              name="assignmentState"
              defaultValue={filters.assignmentState}
              className={inputClass}
            >
              <option value="ANY">Any assignment</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="UNASSIGNED">Unassigned</option>
            </select>
          </label>
          <label className={labelClass}>
            Truck
            <select
              name="truckId"
              defaultValue={params.truckId?.toString() ?? ""}
              className={inputClass}
            >
              <option value="">Any truck</option>
              {board.trucks.map((truck) => (
                <option key={truck.id} value={truck.id}>
                  {truck.unitNumber}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Driver
            <select
              name="driverId"
              defaultValue={params.driverId?.toString() ?? ""}
              className={inputClass}
            >
              <option value="">Any driver</option>
              {board.drivers.map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.name}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Load
            <select
              name="loadId"
              defaultValue={params.loadId?.toString() ?? ""}
              className={inputClass}
            >
              <option value="">Any load</option>
              {loads.map((load) => (
                <option key={load.id} value={load.id}>
                  {load.reference}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Attention
            <select
              name="attention"
              defaultValue={params.attention?.toString() ?? ""}
              className={inputClass}
            >
              <option value="">Any</option>
              <option value="1">Requires attention</option>
              <option value="0">Monitor only</option>
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button className={buttonPrimaryClass}>
              Apply filters
            </button>
            <Link
              href={`/dashboard/command-center?${organizationQuery(organizationId)}`}
              className={buttonSecondaryClass}
            >
              Clear
            </Link>
          </div>
        </form>
      </Panel>

      <div className="mt-8 grid gap-8 xl:grid-cols-[minmax(0,1.7fr)_minmax(18rem,0.8fr)]">
        <section aria-label="Prioritized attention queue">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">Attention queue</h2>
              <p className="mt-1 text-sm text-slate-500">
                {visibleItems.length} of {result.totalItems} operational item
                {result.totalItems === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          {result.summary.requiresAttention === 0 && (
            <div className="mb-4">
              <Notice tone="success">
                There are no current issues requiring attention.
              </Notice>
            </div>
          )}
          {visibleItems.length === 0 ? (
            <EmptyState
              title={
                activeSignalFilter
                  ? "No operational items match this signal filter."
                  : "No operational items match these filters."
              }
            />
          ) : (
            <div className="space-y-4">
              {visibleItems.map((item) => {
                const recommendation = item.risk.intervention.recommended;
                const itemSignal = signalByDeliveryId.get(item.deliveryId);
                const itemSignalCategory = itemSignal
                  ? operationalSignalCategory(itemSignal)
                  : null;
                const candidate = item.risk.reassignmentCandidates.find(
                  (entry) =>
                    entry.truckId === recommendation?.truckId &&
                    entry.driverId === recommendation?.driverId,
                );
                const attentionAccent =
                  item.risk.riskLevel === "HIGH"
                    ? "border-l-rose-500 bg-rose-50/40"
                    : item.risk.riskLevel === "MEDIUM"
                      ? "border-l-amber-400 bg-amber-50/30"
                      : "border-l-slate-200 bg-white";
                return (
                  <article
                    key={item.deliveryId}
                    className={`rounded-xl border border-slate-200 border-l-4 p-5 shadow-sm ${attentionAccent}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                          {item.loadReference} · {item.deliveryReference}
                        </p>
                        <h3 className="mt-1 break-words text-lg font-semibold">
                          {item.customerName}
                        </h3>
                        <p className="mt-1 break-words text-sm text-slate-600">
                          {item.destinationAddress}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge tone={statusTone(item.status)}>
                          {formatLabel(item.status)}
                        </Badge>
                        <Badge tone={riskTone(item.risk.riskLevel)}>
                          {item.risk.riskLevel
                            ? `${formatLabel(item.risk.riskLevel)} risk`
                            : "Insufficient risk data"}
                        </Badge>
                        {item.requiresAttention && (
                          <Badge tone="warning">Requires attention</Badge>
                        )}
                        <Badge tone={connectedBadge(item.connected).tone}>
                          {connectedBadge(item.connected).label}
                        </Badge>
                        {itemSignalCategory === "EXTENDED_STOP" &&
                          itemSignal?.stationaryMinutes !== null &&
                          itemSignal?.stationaryMinutes !== undefined && (
                            <Badge tone="danger">
                              Extended stop · {itemSignal.stationaryMinutes}{" "}
                              min
                            </Badge>
                          )}
                        {itemSignalCategory === "STATIONARY" &&
                          itemSignal?.stationaryMinutes !== null &&
                          itemSignal?.stationaryMinutes !== undefined && (
                            <Badge tone="warning">
                              Stationary · {itemSignal.stationaryMinutes} min
                            </Badge>
                          )}
                      </div>
                    </div>

                    {item.connected && (
                      <p className="mt-2 text-xs text-slate-500">
                        {connectedSourceLine(
                          item.connected,
                          context.organization.timezone,
                        )}
                      </p>
                    )}

                    <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                      <p>
                        <span className="text-slate-500">Current resources: </span>
                        {item.assignment
                          ? `Truck ${item.assignment.truckUnitNumber} · ${item.assignment.driverName}`
                          : "No active truck/driver assignment"}
                      </p>
                      <p>
                        <span className="text-slate-500">Assignment state: </span>
                        {formatLabel(item.assignmentState)}
                        {!item.activeWork && " · terminal"}
                      </p>
                      <p>
                        <span className="text-slate-500">Schedule: </span>
                        ETA{" "}
                        {item.eta
                          ? dateLabel(item.eta, context.organization.timezone)
                          : "not set"}
                        {" · Window "}
                        {item.deliveryWindowStart || item.deliveryWindowEnd
                          ? `${
                              item.deliveryWindowStart
                                ? dateLabel(
                                    item.deliveryWindowStart,
                                    context.organization.timezone,
                                  )
                                : "open"
                            } – ${
                              item.deliveryWindowEnd
                                ? dateLabel(
                                    item.deliveryWindowEnd,
                                    context.organization.timezone,
                                  )
                                : "open"
                            }`
                          : "not set"}
                      </p>
                    </div>

                    <div className="mt-4 rounded-lg border border-slate-100 bg-slate-50 p-4">
                      <p className="text-xs font-semibold text-slate-700">
                        Deterministic operational analysis, not an AI prediction
                      </p>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-slate-700">
                        {item.risk.reasons.map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                      </ul>
                      {item.risk.limitations.length > 0 && (
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-amber-800">
                          {item.risk.limitations.map((limitation) => (
                            <li key={limitation}>{limitation}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {item.risk.riskLevel === "LOW" && (
                      <div className="mt-4">
                        <Notice tone="success">
                          Risk: Low — No recovery action required. Delivery is
                          operating normally; no unresolved operational issue
                          requires dispatcher intervention.
                        </Notice>
                      </div>
                    )}
                    {recommendation &&
                      (item.risk.riskLevel === "MEDIUM" ||
                        item.risk.riskLevel === "HIGH") && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50/70 p-4">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                            TRUXERA recommendation
                          </p>
                          <p className="mt-1 text-sm text-indigo-950">
                            {item.risk.riskLevel === "HIGH"
                              ? "Recovery action recommended. "
                              : "Recovery action may be required. "}
                            Recommended: Truck {recommendation.truckUnitNumber} ·{" "}
                            {recommendation.driverName}
                            {candidate &&
                              ` · ${candidate.capacityUtilizationPercent}% capacity utilized`}
                            {item.risk.intervention.recommendation
                              ?.reasons[0] &&
                              ` — ${item.risk.intervention.recommendation.reasons[0]}`}
                          </p>
                        </div>
                        <Link
                          href={`/dashboard/dispatch?${organizationQuery(organizationId)}#delivery-${item.deliveryId}`}
                          className={buttonPrimaryClass}
                        >
                          Review recovery
                        </Link>
                      </div>
                    )}
                    {!recommendation &&
                      item.risk.intervention.insufficientReassignmentDataCount >
                        0 && (
                        <p className="mt-3 text-xs text-amber-800">
                          No alternative is offered because capacity or other
                          required eligibility evidence is insufficient.
                        </p>
                      )}

                    {item.recentEvents.length > 0 && (
                      <div className="mt-4 border-t border-slate-100 pt-3">
                        <p className="text-xs font-semibold text-slate-600">
                          Recent delivery history
                        </p>
                        <ul className="mt-2 space-y-2">
                          {item.recentEvents.map((event) => (
                            <li
                              key={event.id}
                              className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-slate-600"
                            >
                              <span>
                                {formatEventLabel(event)}{" "}
                                {event.note && `· ${event.note}`}
                              </span>
                              <time dateTime={event.occurredAt.toISOString()}>
                                {dateLabel(
                                  event.occurredAt,
                                  context.organization.timezone,
                                )}
                              </time>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside>
          <Panel title="Recent operational activity" description="Latest assignment and delivery events">
            {result.recentEvents.length === 0 ? (
              <p className="text-sm text-slate-500">
                No operational events recorded.
              </p>
            ) : (
              <ol className="divide-y divide-slate-100">
                {result.recentEvents.map((event) => (
                  <li key={event.id} className="py-4">
                    <p className="text-sm font-medium">
                      {formatEventLabel(event)}
                    </p>
                    {event.note && (
                      <p className="mt-1 text-xs text-slate-600">
                        {event.note}
                      </p>
                    )}
                    <time
                      dateTime={event.occurredAt.toISOString()}
                      className="mt-2 block text-xs text-slate-500"
                    >
                      {dateLabel(event.occurredAt, context.organization.timezone)}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
          {!context.canManage && (
            <p className="mt-4 rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-500">
              Your organization role allows operational viewing but not
              assignment changes.
            </p>
          )}
        </aside>
      </div>
    </TruckShell>
  );
}
