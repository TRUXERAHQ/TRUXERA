import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/src/trucks/truck-policy";
import {
  getAllowedDeliveryStatusTransitions,
} from "@/src/fleet/delivery-lifecycle";
import { analyzeDeliveryRisksForOrganization } from "@/src/fleet/delivery-risk";
import {
  buildOperationalSignals,
  OPERATIONAL_SIGNALS_ACTIVE_STATUSES,
} from "@/src/fleet/operational-signals";
import { OperationalSignalsPanel } from "../../operational-signals";
import { getLoadDetailsForOrganization } from "@/src/prisma/operations-data";
import { getDriverHosForOrganization } from "@/src/prisma/driver-hos-data";
import { getVehicleMotionForOrganization } from "@/src/prisma/vehicle-signals-data";
import {
  evaluateHosDriveRisk,
  formatHosDurationMs,
  type DriverHosView,
} from "@/src/integrations/hos";
import DeliveryStatusForm from "../delivery-status-form";
import DriveTimeForm from "../drive-time-form";
import ScheduleForm from "../schedule-form";
import VehicleTypeForm from "../vehicle-type-form";
import { formatTruckVehicleType } from "@/src/trucks/truck-type";
import {
  DeliveryChain,
  RecoveryImpactPanel,
} from "../delivery-chain";
import {
  buildDeliveryChain,
  buildRecoveryImpact,
} from "@/src/dashboard/delivery-chain";
import {
  buildDownstreamImpact,
  buildWhatHappened,
} from "@/src/dashboard/load-impact";
import {
  DownstreamImpactPanel,
  WhatHappenedPanel,
} from "../load-impact";
import { buildRecoveryResult } from "@/src/dashboard/recovery-result";
import { RecoveryResultPanel } from "../recovery-result";
import { buildMeasureImpact } from "@/src/dashboard/measure-impact";
import { MeasureImpactPanel } from "../measure-impact";
import { buildRecoveryReport } from "@/src/dashboard/recovery-report";
import { RecoveryReportPanel } from "../recovery-report";
import { buildAssignmentVehicleReport } from "@/src/dashboard/assignment-report";
import { AssignmentVehicleReportPanel } from "../assignment-report";
import {
  getOperationsPageContext,
  organizationQuery,
  type OperationsSearchParams,
} from "../../operations-page-data";
import TruckShell from "../../trucks/truck-shell";
import {
  BackLink,
  Badge,
  buttonPrimaryClass,
  buttonSecondaryClass,
  labelClass,
  Notice,
  riskTone,
  statusTone,
} from "../../ui";

type Props = {
  params: Promise<{ loadId: string }>;
  searchParams: Promise<OperationsSearchParams>;
};

function formatLabel(value: string) {
  return value.toLowerCase().replaceAll("_", " ");
}

function getEventTitle(event: {
  type: string;
  toStatus: string | null;
  note: string | null;
}) {
  if (event.type === "ASSIGNMENT_CHANGED") {
    if (event.note?.startsWith("Reassigned")) return "Reassignment";
    if (event.note?.startsWith("Active assignment ended")) {
      return "Assignment ended";
    }
    return "Assignment change";
  }
  if (event.type === "STATUS_CHANGED") {
    if (event.toStatus === "DELIVERED") return "Delivery completed";
    if (event.toStatus === "FAILED") return "Delivery failed";
    if (event.toStatus === "CANCELLED") return "Delivery cancelled";
    return "Status change";
  }
  return formatLabel(event.type);
}

export default function LoadDetailsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-background p-8 text-slate-600">Loading load details...</main>}>
      <LoadDetailsContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function LoadDetailsContent({ params, searchParams }: Props) {
  const [{ loadId }, query] = await Promise.all([params, searchParams]);
  if (!isUuid(loadId)) notFound();

  const context = await getOperationsPageContext(query);
  const details = await getLoadDetailsForOrganization(
    context.userId,
    context.organization.id,
    loadId,
  );
  if (!details) notFound();

  // HOS read path for the deterministic drive-time check: one authorized
  // signal read per driver with an active assignment on this load.
  const assignedDriverIds = [
    ...new Set(
      details.assignments
        .filter((assignment) => assignment.endedAt === null)
        .map((assignment) => assignment.driverId),
    ),
  ];
  const hosEntries = await Promise.all(
    assignedDriverIds.map(
      async (driverId) =>
        [
          driverId,
          await getDriverHosForOrganization(
            context.userId,
            context.organization.id,
            driverId,
          ),
        ] as const,
    ),
  );
  const hosByDriverId = new Map<string, DriverHosView>(
    hosEntries.filter(
      (entry): entry is readonly [string, DriverHosView] =>
        entry[1] !== null,
    ),
  );

  const assignmentsByDeliveryId = new Map(
    details.assignments
      .filter((assignment) => assignment.endedAt === null)
      .map((assignment) => [assignment.deliveryId, assignment]),
  );
  const eventsByDeliveryId = new Map<string, typeof details.events>();
  for (const event of details.events) {
    const events = eventsByDeliveryId.get(event.deliveryId) ?? [];
    events.push(event);
    eventsByDeliveryId.set(event.deliveryId, events);
  }
  const riskAssignmentsById = new Map(
    details.assignments.map((assignment) => [
      assignment.id,
      {
        ...assignment,
        delivery: {
          organizationId: context.organization.id,
          loadId: details.load.id,
        },
      },
    ]),
  );
  for (const assignment of details.organizationActiveAssignments) {
    if (assignment.delivery) {
      riskAssignmentsById.set(assignment.id, {
        ...assignment,
        delivery: {
          organizationId: assignment.delivery.organizationId,
          loadId: assignment.delivery.loadId,
        },
      });
    }
  }
  const analyzedAt = new Date();
  const assignedTruckIds = [
    ...new Set(
      details.assignments
        .filter((assignment) => assignment.endedAt === null)
        .map((assignment) => assignment.truckId),
    ),
  ];
  const vehicleMotion = await getVehicleMotionForOrganization(
    context.userId,
    context.organization.id,
    assignedTruckIds,
    analyzedAt,
  );

  const riskAnalyses = new Map(
    analyzeDeliveryRisksForOrganization({
      organizationId: context.organization.id,
      analyzedAt,
      deliveries: details.deliveries.map((delivery) => ({
        ...delivery,
        load: {
          weightKg: details.load.weightKg,
          requiredVehicleType: details.load.requiredVehicleType,
        },
      })),
      trucks: details.organizationTrucks.map((truck) => ({
        id: truck.id,
        organizationId: truck.organizationId,
        unitNumber: truck.unitNumber,
        status: truck.status,
        deactivatedAt: truck.deactivatedAt,
        capacityKg:
          truck.capacityKg === null ? null : Number(truck.capacityKg),
        vehicleType: truck.vehicleType,
      })),
      drivers: details.organizationDrivers.map((driver) => ({
        id: driver.id,
        organizationId: driver.organizationId,
        name: driver.name,
        status: driver.status,
      })),
      assignments: [...riskAssignmentsById.values()],
      events: details.events,
      vehicleMotionByTruckId: vehicleMotion ?? undefined,
    }).map(({ deliveryId, analysis }) => [deliveryId, analysis] as const),
  );
  const riskLevelByDeliveryId = new Map(
    [...riskAnalyses].map(([deliveryId, analysis]) => [
      deliveryId,
      { riskLevel: analysis.riskLevel },
    ]),
  );
  const assignmentsAllByDeliveryId = new Map<
    string,
    typeof details.assignments
  >();
  for (const assignment of details.assignments) {
    const list = assignmentsAllByDeliveryId.get(assignment.deliveryId) ?? [];
    list.push(assignment);
    assignmentsAllByDeliveryId.set(assignment.deliveryId, list);
  }
  const loadImpactInput = {
    deliveries: details.deliveries,
    loadCustomerName: details.load.customerName,
    riskByDeliveryId: riskLevelByDeliveryId,
    assignmentsByDeliveryId: assignmentsAllByDeliveryId,
    eventsByDeliveryId,
    timezone: context.organization.timezone,
  };
  const whatHappened = buildWhatHappened(loadImpactInput);
  const downstreamImpact = buildDownstreamImpact(loadImpactInput);
  const chainNodes = buildDeliveryChain({
    deliveries: details.deliveries,
    loadCustomerName: details.load.customerName,
    riskByDeliveryId: riskLevelByDeliveryId,
    activeAssignmentByDeliveryId: new Map(
      [...assignmentsByDeliveryId].map(([deliveryId, assignment]) => [
        deliveryId,
        {
          truckUnitNumber: assignment.truck.unitNumber,
          driverName: assignment.driver.name,
        },
      ]),
    ),
    timezone: context.organization.timezone,
  });

  return (
    <TruckShell organizations={context.organizations} organization={context.organization} activeSection="loads">
      <div className="mx-auto max-w-5xl">
        <BackLink href={`/dashboard/loads?${organizationQuery(context.organization.id)}`}>
          Back to loads
        </BackLink>
        {(context.created ||
          context.updated ||
          context.statusUpdated ||
          context.driveTimeUpdated ||
          context.scheduleUpdated ||
          context.vehicleTypeUpdated) && (
          <div className="mt-5">
            <Notice tone="success">
              {context.created
                ? "Load and delivery stops created."
                : context.statusUpdated
                  ? "Delivery status updated and recorded in event history."
                  : context.driveTimeUpdated
                    ? "Required driving time updated."
                    : context.scheduleUpdated
                      ? "Delivery schedule updated."
                      : context.vehicleTypeUpdated
                      ? "Required vehicle type updated."
                      : "Load details updated."}
            </Notice>
          </div>
        )}

        <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-500">Load details</p>
              <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                {details.load.reference}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                {details.load.customerName}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {context.canManage && (
                <Link
                  href={`/dashboard/loads/${encodeURIComponent(loadId)}/edit?${organizationQuery(context.organization.id)}`}
                  className={buttonSecondaryClass}
                >
                  Edit safe details
                </Link>
              )}
              <Link
                href={`/dashboard/dispatch?${organizationQuery(context.organization.id)}`}
                className={buttonPrimaryClass}
              >
                Open dispatch
              </Link>
            </div>
          </div>
          <dl className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
            <div>
              <dt className={labelClass}>Pickup address</dt>
              <dd className="mt-1 break-words text-sm font-medium text-slate-800">
                {details.load.pickupAddress}
              </dd>
            </div>
            <div>
              <dt className={labelClass}>Load weight</dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">
                {details.load.weightKg === null
                  ? "Not recorded"
                  : `${Number(details.load.weightKg).toLocaleString()} kg`}
              </dd>
            </div>
            <div>
              <dt className={labelClass}>Required vehicle type</dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">
                {details.load.requiredVehicleType === null
                  ? "No requirement"
                  : formatTruckVehicleType(details.load.requiredVehicleType)}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className={labelClass}>Cargo</dt>
              <dd className="mt-1 break-words text-sm font-medium text-slate-800">
                {details.load.cargoDescription ?? "Not recorded"}
              </dd>
            </div>
          </dl>
          {context.canManage && (
            <VehicleTypeForm
              organizationId={context.organization.id}
              loadId={details.load.id}
              currentVehicleType={details.load.requiredVehicleType}
            />
          )}
        </section>

        <DeliveryChain nodes={chainNodes} />

        <WhatHappenedPanel statements={whatHappened.statements} />

        <DownstreamImpactPanel
          entries={downstreamImpact.entries}
          hasOperationalDisruption={whatHappened.hasDisruption}
        />

        <section className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-indigo-100 bg-gradient-to-r from-indigo-50/70 to-white px-5 py-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-900">
              <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[3px] bg-indigo-500" />
              Delivery stops
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Status, risk, ETA, and assignments come from the stored delivery
              and dispatch records.
            </p>
          </div>
          {details.deliveries.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-600">
              This load has no delivery stops.
            </p>
          ) : (
            <ol className="divide-y divide-slate-100">
              {details.deliveries.map((delivery) => {
                const assignment = assignmentsByDeliveryId.get(delivery.id);
                const events = eventsByDeliveryId.get(delivery.id) ?? [];
                const deliveryAssignments = details.assignments.filter(
                  (item) => item.deliveryId === delivery.id,
                );
                const risk = riskAnalyses.get(delivery.id);
                const operationalSignals =
                  assignment ||
                  OPERATIONAL_SIGNALS_ACTIVE_STATUSES.has(delivery.status)
                    ? buildOperationalSignals({
                        hasActiveAssignment: assignment !== undefined,
                        motion: assignment
                          ? vehicleMotion?.[assignment.truckId]
                          : null,
                        now: analyzedAt,
                      })
                    : null;
                const statusTransitions =
                  getAllowedDeliveryStatusTransitions(delivery.status);
                const driverHos = assignment
                  ? hosByDriverId.get(assignment.driverId)
                  : undefined;
                const hosRisk = driverHos
                  ? evaluateHosDriveRisk({
                      hos: driverHos,
                      requiredDrivingTimeMs:
                        delivery.requiredDriveMinutes === null
                          ? null
                          : delivery.requiredDriveMinutes * 60_000,
                    })
                  : null;
                return (
                  <li key={delivery.id} className="px-5 py-5">
                    <div className="grid gap-4 md:grid-cols-4">
                      <div className="min-w-0">
                        <p className={labelClass}>Stop {delivery.stopNumber}</p>
                        <p className="mt-1 break-words text-sm font-semibold text-slate-900">
                          {delivery.reference ?? details.load.reference}
                        </p>
                        <p className="mt-1 break-words text-xs text-slate-500">
                          {delivery.recipientName ?? "Recipient not recorded"}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className={labelClass}>Destination</p>
                        <p className="mt-1 break-words text-sm text-slate-700">
                          {delivery.destinationAddress}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className={labelClass}>Status / risk</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <Badge tone={statusTone(delivery.status)}>
                            {formatLabel(delivery.status)}
                          </Badge>
                          <Badge tone={riskTone(risk?.riskLevel ?? null)}>
                            {risk?.riskLevel
                              ? `${formatLabel(risk.riskLevel)} risk`
                              : "Risk not assessed"}
                          </Badge>
                        </div>
                        <p className="mt-2 text-xs text-slate-500">
                          ETA:{" "}
                          {delivery.eta
                            ? new Intl.DateTimeFormat("en-US", {
                                dateStyle: "medium",
                                timeZone: context.organization.timezone,
                              }).format(delivery.eta)
                            : "Not set"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Window:{" "}
                          {delivery.deliveryWindowStart ||
                          delivery.deliveryWindowEnd
                            ? `${
                                delivery.deliveryWindowStart
                                  ? new Intl.DateTimeFormat("en-US", {
                                      dateStyle: "medium",
                                      timeStyle: "short",
                                      timeZone:
                                        context.organization.timezone,
                                    }).format(
                                      delivery.deliveryWindowStart,
                                    )
                                  : "open"
                              } – ${
                                delivery.deliveryWindowEnd
                                  ? new Intl.DateTimeFormat("en-US", {
                                      dateStyle: "medium",
                                      timeStyle: "short",
                                      timeZone:
                                        context.organization.timezone,
                                    }).format(delivery.deliveryWindowEnd)
                                  : "open"
                              }`
                            : "Not set"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Load weight:{" "}
                          {details.load.weightKg === null
                            ? "Not recorded"
                            : `${Number(details.load.weightKg).toLocaleString()} kg`}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Required drive:{" "}
                          {delivery.requiredDriveMinutes === null
                            ? "Not set"
                            : formatHosDurationMs(
                                delivery.requiredDriveMinutes * 60_000,
                              )}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className={labelClass}>Current assignment</p>
                        <p className="mt-1 break-words text-sm font-medium text-slate-800">
                          {assignment
                            ? `Truck ${assignment.truck.unitNumber} · ${assignment.driver.name}`
                            : "Unassigned"}
                        </p>
                        {hosRisk && (
                          <p className="mt-1.5">
                            <Badge
                              tone={
                                hosRisk.state === "AT_RISK"
                                  ? "warning"
                                  : hosRisk.state === "CLEAR"
                                    ? "success"
                                    : "neutral"
                              }
                            >
                              {hosRisk.state === "AT_RISK"
                                ? "HOS drive risk"
                                : hosRisk.state === "CLEAR"
                                  ? "HOS drive time sufficient"
                                  : hosRisk.state === "STALE"
                                    ? "HOS data stale"
                                    : "HOS drive check unavailable"}
                            </Badge>
                            {hosRisk.state === "AT_RISK" &&
                              hosRisk.detail && (
                                <span className="mt-1 block text-xs text-amber-800">
                                  {hosRisk.detail}
                                </span>
                              )}
                          </p>
                        )}
                      </div>
                    </div>

                    {context.canManage && (
                      <ScheduleForm
                        organizationId={context.organization.id}
                        deliveryId={delivery.id}
                        loadId={details.load.id}
                        timezone={context.organization.timezone}
                        eta={delivery.eta}
                        deliveryWindowStart={delivery.deliveryWindowStart}
                        deliveryWindowEnd={delivery.deliveryWindowEnd}
                      />
                    )}

                    {risk && (
                      <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                              <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[3px] bg-indigo-500" />
                              Deterministic risk analysis
                            </h3>
                            <p className="mt-1 text-xs text-slate-600">
                              Risk {risk.riskLevel ? formatLabel(risk.riskLevel) : "insufficient data"}
                            </p>
                          </div>
                          {risk.intervention.action && (
                            <Link
                              href={`/dashboard/dispatch?${organizationQuery(context.organization.id)}`}
                              className={`${buttonSecondaryClass} px-3 py-1.5 text-xs`}
                            >
                              {risk.intervention.action}
                            </Link>
                          )}
                        </div>
                        <p className="mt-2 text-xs text-slate-500">
                          Explainable operational analysis, not an AI prediction.
                        </p>
                        <ul className="mt-3 list-disc space-y-1 pl-4 text-sm text-slate-700">
                          {risk.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                        </ul>
                        {risk.evidence.length > 0 && (
                          <p className="mt-3 text-xs text-slate-500">
                            Evidence: {risk.evidence.join(" ")}
                          </p>
                        )}
                        {risk.limitations.length > 0 && (
                          <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-amber-800">
                            {risk.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
                          </ul>
                        )}
                        {(risk.riskLevel === "MEDIUM" ||
                          risk.riskLevel === "HIGH") &&
                          risk.intervention.eligibleReassignmentCount > 0 && (
                          <p className="mt-3 text-xs text-slate-600">
                            {risk.intervention.recommendation ? (
                              <>
                                TRUXERA recommends Truck{" "}
                                {
                                  risk.intervention.recommendation
                                    .truckUnitNumber
                                }{" "}
                                ·{" "}
                                {
                                  risk.intervention.recommendation.driverName
                                }{" "}
                                ({
                                  risk.intervention.recommendation
                                    .capacityUtilizationPercent
                                }
                                % capacity).{" "}
                                {
                                  risk.intervention.recommendation.reasons[0]
                                }{" "}
                              </>
                            ) : (
                              <>
                                {risk.intervention
                                  .eligibleReassignmentCount}{" "}
                                eligible reassignment candidate(s) found.{" "}
                              </>
                            )}
                            A dispatcher must approve any reassignment.
                          </p>
                        )}
                      </div>
                    )}

                    {operationalSignals && (
                      <OperationalSignalsPanel
                        signals={operationalSignals}
                        timezone={context.organization.timezone}
                      />
                    )}

                    <RecoveryImpactPanel
                      impact={buildRecoveryImpact({
                        delivery: {
                          status: delivery.status,
                          eta: delivery.eta,
                          deliveredAt: delivery.deliveredAt,
                        },
                        events,
                        assignments: deliveryAssignments,
                        riskLevel: risk?.riskLevel ?? null,
                        timezone: context.organization.timezone,
                      })}
                    />

                    {(() => {
                      const recoveryResult = buildRecoveryResult({
                        delivery: {
                          id: delivery.id,
                          reference: delivery.reference,
                          stopNumber: delivery.stopNumber,
                          status: delivery.status,
                          eta: delivery.eta,
                        },
                        assignments: deliveryAssignments,
                        events,
                        riskLevel: risk?.riskLevel ?? null,
                        timezone: context.organization.timezone,
                      });
                      const measureImpact = buildMeasureImpact({
                        recovery: recoveryResult,
                        delivery: {
                          id: delivery.id,
                          reference: delivery.reference,
                          stopNumber: delivery.stopNumber,
                          status: delivery.status,
                          eta: delivery.eta,
                          deliveredAt: delivery.deliveredAt,
                          deliveryWindowStart:
                            delivery.deliveryWindowStart,
                          deliveryWindowEnd: delivery.deliveryWindowEnd,
                        },
                        downstreamEntries: downstreamImpact.entries,
                        beforeEta: null,
                        mileage: null,
                        fuel: null,
                        labor: null,
                        timezone: context.organization.timezone,
                      });
                      const recoveryReport = buildRecoveryReport({
                        load: {
                          reference: details.load.reference,
                          customerName: details.load.customerName,
                        },
                        delivery: {
                          id: delivery.id,
                          reference: delivery.reference,
                          stopNumber: delivery.stopNumber,
                          recipientName: delivery.recipientName,
                          status: delivery.status,
                          eta: delivery.eta,
                          deliveredAt: delivery.deliveredAt,
                          deliveryWindowEnd: delivery.deliveryWindowEnd,
                        },
                        timezone: context.organization.timezone,
                        assignments: deliveryAssignments,
                        events,
                        riskLevel: risk?.riskLevel ?? null,
                        currentRecommendation:
                          risk?.intervention.recommendation ?? null,
                        recoveryResult,
                        measureImpact,
                        downstreamEntries: downstreamImpact.entries,
                      });
                      const assignmentReport =
                        buildAssignmentVehicleReport({
                          delivery: {
                            reference: delivery.reference,
                            stopNumber: delivery.stopNumber,
                          },
                          assignments: deliveryAssignments,
                          timezone: context.organization.timezone,
                        });
                      return (
                        <>
                          <RecoveryResultPanel result={recoveryResult} />
                          <MeasureImpactPanel impact={measureImpact} />
                          <RecoveryReportPanel report={recoveryReport} />
                          <AssignmentVehicleReportPanel
                            report={assignmentReport}
                          />
                        </>
                      );
                    })()}

                    {context.canManage && (
                      <DriveTimeForm
                        organizationId={context.organization.id}
                        deliveryId={delivery.id}
                        loadId={details.load.id}
                        currentMinutes={delivery.requiredDriveMinutes}
                      />
                    )}

                    {context.canManage && statusTransitions.length > 0 && (
                      <DeliveryStatusForm
                        organizationId={context.organization.id}
                        deliveryId={delivery.id}
                        currentStatus={delivery.status}
                        choices={statusTransitions}
                      />
                    )}
                    {statusTransitions.length === 0 && (
                      <p className="mt-4 text-xs text-slate-500">
                        This delivery is in a terminal status; no further
                        transitions are allowed.
                      </p>
                    )}
                    {!context.canManage && statusTransitions.length > 0 && (
                      <p className="mt-4 text-xs text-slate-500">
                        Your role allows delivery history viewing only.
                      </p>
                    )}

                    <div className="mt-5 rounded-lg border border-slate-200 bg-white p-4">
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                        <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[3px] bg-indigo-500" />
                        Operational history
                      </h3>
                      {events.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-500">
                          No delivery events recorded.
                        </p>
                      ) : (
                        <ol className="mt-3 space-y-3">
                          {events.map((event) => (
                            <li
                              key={event.id}
                              className="border-l-2 border-slate-200 pl-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-medium text-slate-800">
                                  {getEventTitle(event)}
                                </span>
                                <time
                                  dateTime={event.occurredAt.toISOString()}
                                  className="text-xs text-slate-500"
                                >
                                  {new Intl.DateTimeFormat("en-US", {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                    timeZone: context.organization.timezone,
                                  }).format(event.occurredAt)}
                                </time>
                              </div>
                              {event.fromStatus || event.toStatus ? (
                                <p className="mt-1 text-xs capitalize text-slate-500">
                                  {event.fromStatus
                                    ? formatLabel(event.fromStatus)
                                    : "Initial"}{" "}
                                  → {event.toStatus
                                    ? formatLabel(event.toStatus)
                                    : "—"}
                                </p>
                              ) : null}
                              {event.note && (
                                <p className="mt-1 text-sm text-slate-600">
                                  {event.note}
                                </p>
                              )}
                              {event.actor?.name && (
                                <p className="mt-1 text-xs text-slate-400">
                                  Recorded by {event.actor.name}
                                </p>
                              )}
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </TruckShell>
  );
}
