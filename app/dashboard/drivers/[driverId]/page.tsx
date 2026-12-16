import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/src/trucks/truck-policy";
import { getDriverDetailsForOrganization } from "@/src/prisma/operations-data";
import { getDriverHosForOrganization } from "@/src/prisma/driver-hos-data";
import {
  evaluateHosDriveRisk,
  formatDutyStatus,
  formatHosDurationMs,
  formatHosDurationSeconds,
  formatHosFreshness,
  type DriverHosView,
} from "@/src/integrations/hos";
import {
  getOperationsPageContext,
  organizationQuery,
  type OperationsSearchParams,
} from "../../operations-page-data";
import { PROVIDER_VEHICLE_ASSIGNMENT_SOURCES } from "@/src/integrations/materialize/fleet";
import { formatTruckVehicleType } from "@/src/trucks/truck-type";
import TruckShell from "../../trucks/truck-shell";
import {
  BackLink,
  Badge,
  buttonSecondaryClass,
  labelClass,
  Notice,
  resourceStatusTone,
} from "../../ui";

type Props = {
  params: Promise<{ driverId: string }>;
  searchParams: Promise<OperationsSearchParams>;
};

function formatDate(value: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(value);
}

export default function DriverDetailsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-background p-8 text-slate-600">Loading driver details...</main>}>
      <DriverDetailsContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function DriverDetailsContent({ params, searchParams }: Props) {
  const [{ driverId }, query] = await Promise.all([params, searchParams]);
  if (!isUuid(driverId)) notFound();

  const context = await getOperationsPageContext(query);
  const [details, hos] = await Promise.all([
    getDriverDetailsForOrganization(
      context.userId,
      context.organization.id,
      driverId,
    ),
    getDriverHosForOrganization(
      context.userId,
      context.organization.id,
      driverId,
    ),
  ]);
  if (!details) notFound();

  return (
    <TruckShell organizations={context.organizations} organization={context.organization} activeSection="drivers">
      <div className="mx-auto max-w-4xl">
        <BackLink href={`/dashboard/drivers?${organizationQuery(context.organization.id)}`}>
          Back to drivers
        </BackLink>

        {(context.created || context.updated) && (
          <div className="mt-5">
            <Notice tone="success">
              {context.created ? "Driver added." : "Driver details saved."}
            </Notice>
          </div>
        )}
        {context.hasError && (
          <div className="mt-5">
            <Notice tone="danger">
              The driver operation could not be completed.
            </Notice>
          </div>
        )}

        <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-500">Driver details</p>
              <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                {details.driver.name}
              </h1>
              <Badge
                tone={resourceStatusTone(details.driver.status)}
                className="mt-3"
              >
                {details.driver.status.toLowerCase().replaceAll("_", " ")}
              </Badge>
            </div>
            {context.canManage && (
              <Link
                href={`/dashboard/drivers/${encodeURIComponent(driverId)}/edit?${organizationQuery(context.organization.id)}`}
                className={buttonSecondaryClass}
              >
                Edit driver
              </Link>
            )}
          </div>

          <dl className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
            <div>
              <dt className={labelClass}>Phone</dt>
              <dd className="mt-1 break-words text-sm font-medium text-slate-800">
                {details.driver.phone ?? "Not recorded"}
              </dd>
            </div>
            <div>
              <dt className={labelClass}>License number</dt>
              <dd className="mt-1 break-words text-sm font-medium text-slate-800">
                {details.driver.licenseNumber ?? "Not recorded"}
              </dd>
            </div>
            <div>
              <dt className={labelClass}>Last updated</dt>
              <dd className="mt-1 text-sm font-medium text-slate-800">
                {formatDate(details.driver.updatedAt, context.organization.timezone)}
              </dd>
            </div>
          </dl>
        </section>

        <ProviderVehicleCard
          assignments={details.providerAssignments}
          providerKeys={details.driverProviderKeys}
          organizationId={context.organization.id}
        />

        <DriverHosCard hos={hos} />

        <section className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-indigo-100 bg-gradient-to-r from-indigo-50/70 to-white px-5 py-4">
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-900">
              <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[3px] bg-indigo-500" />
              Current assignments
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Only active dispatch records for this organization are shown.
            </p>
          </div>
          {details.assignments.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-600">
              This driver has no current assignments.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {details.assignments.map((assignment) => {
                const driveMinutes =
                  assignment.delivery.requiredDriveMinutes;
                const hosRisk =
                  hos !== null && driveMinutes !== null
                    ? evaluateHosDriveRisk({
                        hos,
                        requiredDrivingTimeMs: driveMinutes * 60_000,
                      })
                    : null;
                return (
                <li key={assignment.id} className="grid gap-4 px-5 py-5 sm:grid-cols-3">
                  <div className="min-w-0">
                    <p className={labelClass}>Load / stop</p>
                    <p className="mt-1 break-words text-sm font-semibold text-slate-900">
                      {assignment.delivery.load.reference} · Stop {assignment.delivery.stopNumber}
                    </p>
                    <p className="mt-1 break-words text-xs text-slate-500">
                      {assignment.delivery.destinationAddress}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Required drive:{" "}
                      {driveMinutes === null
                        ? "Not set"
                        : formatHosDurationMs(driveMinutes * 60_000)}
                    </p>
                    {hosRisk && hosRisk.state !== "UNAVAILABLE" && (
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
                              : "HOS data stale"}
                        </Badge>
                        {hosRisk.state === "AT_RISK" && hosRisk.detail && (
                          <span className="mt-1 block text-xs text-amber-800">
                            {hosRisk.detail}
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className={labelClass}>Truck</p>
                    <p className="mt-1 break-words text-sm font-semibold text-slate-900">
                      {assignment.truck.unitNumber}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className={labelClass}>Assigned</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {formatDate(assignment.assignedAt, context.organization.timezone)}
                    </p>
                  </div>
                </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </TruckShell>
  );
}

type ProviderAssignmentRow = {
  id: string;
  providerKey: string;
  observedAt: Date;
  truck: {
    id: string;
    unitNumber: string;
    vehicleType: string | null;
    make: string | null;
    model: string | null;
    year: number | null;
  };
};

function ProviderVehicleCard({
  assignments,
  providerKeys,
  organizationId,
}: {
  assignments: ProviderAssignmentRow[];
  providerKeys: string[];
  organizationId: string;
}) {
  const assignmentCapable = providerKeys.filter((key) =>
    PROVIDER_VEHICLE_ASSIGNMENT_SOURCES.has(key),
  );

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">
          Assigned vehicle
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Provider-reported pairing between this driver and a vehicle. This is
          separate from TRUXERA dispatch assignments.
        </p>
      </div>
      <div className="px-5 py-5">
        {assignments.length > 0 ? (
          <ul className="space-y-4">
            {assignments.map((assignment) => {
              const truck = assignment.truck;
              const vehicleLabel = [truck.make, truck.model]
                .filter(Boolean)
                .join(" ");
              const vehicleDetail = [
                vehicleLabel || null,
                truck.year ? String(truck.year) : null,
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <li
                  key={assignment.id}
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-slate-900">
                      <Link
                        href={`/dashboard/trucks/${encodeURIComponent(truck.id)}?${organizationQuery(organizationId)}`}
                        className="hover:underline"
                      >
                        {truck.unitNumber}
                      </Link>
                      <span className="ml-2 font-normal text-slate-500">
                        {formatTruckVehicleType(truck.vehicleType)}
                      </span>
                    </p>
                    <p className="mt-0.5 break-words text-xs text-slate-500">
                      {vehicleDetail || "Vehicle details not reported"}
                    </p>
                  </div>
                  <div className="text-right">
                    <Badge tone="neutral">{assignment.providerKey}</Badge>
                    <p className="mt-1 text-xs text-slate-500">
                      Provider-reported ·{" "}
                      {formatHosFreshness(assignment.observedAt.toISOString())}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : assignmentCapable.length > 0 ? (
          <p className="text-sm text-slate-600">
            No provider vehicle assignment reported.
            <span className="mt-1 block text-xs text-slate-500">
              {assignmentCapable.join(", ")} is connected but reports no
              current driver-vehicle pairing for this driver.
            </span>
          </p>
        ) : (
          <p className="text-sm text-slate-600">
            Provider vehicle assignment unavailable
            <span className="mt-1 block text-xs text-slate-500">
              Connected providers do not report driver-to-vehicle assignments.
            </span>
          </p>
        )}
      </div>
    </section>
  );
}

function HosClock({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className={labelClass}>{label}</dt>
      <dd className="mt-1 text-sm font-semibold text-slate-900">{value}</dd>
    </div>
  );
}

function DriverHosCard({ hos }: { hos: DriverHosView | null }) {
  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">
          Hours of service
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Reported by the driver&apos;s connected ELD provider. TRUXERA does not
          enforce compliance — dispatchers make the final call.
        </p>
      </div>

      <div className="px-5 py-5">
        {hos === null ? (
          <p className="text-sm text-slate-600">
            HOS data is not available for your role.
          </p>
        ) : hos.kind === "unavailable" ? (
          <p className="text-sm text-slate-600">
            No HOS data has been received for this driver yet.
          </p>
        ) : hos.kind === "historical" ? (
          <div className="space-y-3">
            <Badge tone="neutral">historical totals</Badge>
            <p className="text-sm text-slate-600">
              {hos.providerKey === "motive"
                ? "Motive reports daily HOS totals, not real-time clocks. These are recorded duty durations — not current remaining time."
                : "This provider reports historical duty totals, not real-time clocks."}
            </p>
            {hos.date && (
              <p className="text-xs text-slate-500">Record date: {hos.date}</p>
            )}
            <dl className="grid gap-4 sm:grid-cols-3">
              <HosClock
                label="Driving"
                value={formatHosDurationSeconds(hos.totals.drivingSeconds)}
              />
              <HosClock
                label="On duty"
                value={formatHosDurationSeconds(hos.totals.onDutySeconds)}
              />
              <HosClock
                label="Off duty"
                value={formatHosDurationSeconds(hos.totals.offDutySeconds)}
              />
              <HosClock
                label="Sleeper"
                value={formatHosDurationSeconds(hos.totals.sleeperSeconds)}
              />
              <HosClock
                label="Waiting"
                value={formatHosDurationSeconds(hos.totals.waitingSeconds)}
              />
            </dl>
            <p className="text-xs text-slate-500">
              {hos.stale
                ? `Stale — last updated ${formatHosFreshness(hos.sourceTimestamp)}`
                : `Updated ${formatHosFreshness(hos.sourceTimestamp)}`}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={hos.stale ? "warning" : "success"}>
                {hos.stale ? "HOS data stale" : formatDutyStatus(hos.dutyStatus)}
              </Badge>
              {hos.conflict && <Badge tone="warning">conflicting sources</Badge>}
            </div>
            {hos.stale && (
              <Notice tone="warning">
                HOS clocks may be out of date — last updated{" "}
                {formatHosFreshness(hos.sourceTimestamp)}. Treat remaining
                times with caution.
              </Notice>
            )}
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <HosClock
                label="Drive remaining"
                value={formatHosDurationMs(hos.clocks.driveRemainingMs)}
              />
              <HosClock
                label="Shift remaining"
                value={formatHosDurationMs(hos.clocks.shiftRemainingMs)}
              />
              <HosClock
                label="Cycle remaining"
                value={formatHosDurationMs(hos.clocks.cycleRemainingMs)}
              />
              <HosClock
                label="Until break"
                value={formatHosDurationMs(hos.clocks.timeUntilBreakMs)}
              />
            </dl>
            <p className="text-xs text-slate-500">
              {hos.stale
                ? `Stale — last updated ${formatHosFreshness(hos.sourceTimestamp)}`
                : `Updated ${formatHosFreshness(hos.sourceTimestamp)}`}
              {hos.providerKey ? ` · via ${hos.providerKey}` : ""}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
