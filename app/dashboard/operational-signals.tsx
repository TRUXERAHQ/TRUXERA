import type { OperationalSignalsView } from "@/src/fleet/operational-signals";
import { Badge } from "./ui";

const NOT_ASSESSED_LABELS: Record<string, string> = {
  NO_ACTIVE_ASSIGNMENT:
    "No active truck/driver assignment — vehicle telemetry is not expected.",
  NO_TELEMATICS:
    "No vehicle telemetry received from a connected provider.",
  NO_LOCATION_DATA: "The provider has not reported a vehicle location yet.",
  STALE_DATA: "The latest location report is stale.",
  CONFLICTING_DATA:
    "Conflicting location reports are being received; the latest value is withheld.",
  INSUFFICIENT_LOCATION_DETAIL:
    "Location reports do not include usable motion detail.",
};

function formatObservedAt(iso: string, timezone: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(iso));
}

/**
 * Display-only operational telemetry panel. Visually distinct from the
 * deterministic risk block (indigo/slate) and recovery options: signals are
 * observations, never risk levels, and never feed back into risk scoring.
 */
export function OperationalSignalsPanel({
  signals,
  timezone,
}: {
  signals: OperationalSignalsView;
  timezone: string;
}) {
  return (
    <div className="mt-3 rounded-lg border border-teal-200 bg-teal-50/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-teal-800">
          <span
            aria-hidden="true"
            className="inline-block h-2 w-2 rounded-[3px] bg-teal-500"
          />
          Operational signals
        </p>
        <Badge
          tone={
            signals.state === "MOVING"
              ? "success"
              : signals.state === "STATIONARY"
                ? "warning"
                : "neutral"
          }
        >
          {signals.state === "MOVING"
            ? "Vehicle moving"
            : signals.state === "STATIONARY"
              ? "Vehicle stationary"
              : "Signals not assessed"}
        </Badge>
      </div>
      <p className="mt-1 text-xs text-teal-900/70">
        Telemetry observations only — these do not change the risk level.
      </p>

      {signals.state === "NOT_ASSESSED" ? (
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {signals.reason
            ? NOT_ASSESSED_LABELS[signals.reason]
            : "Signal data is unavailable."}
        </p>
      ) : (
        <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {signals.state === "STATIONARY" &&
            signals.stationaryMinutes !== null && (
              <div>
                <dt className="text-xs text-teal-900/60">Stationary for</dt>
                <dd className="font-medium text-slate-800">
                  {signals.stationaryMinutes} min
                </dd>
              </div>
            )}
          {signals.speedMilesPerHour !== null && (
            <div>
              <dt className="text-xs text-teal-900/60">Reported speed</dt>
              <dd className="font-medium text-slate-800">
                {signals.speedMilesPerHour} mph
              </dd>
            </div>
          )}
          {signals.lastObservedAt && (
            <div>
              <dt className="text-xs text-teal-900/60">Last observed</dt>
              <dd className="font-medium text-slate-800">
                {formatObservedAt(signals.lastObservedAt, timezone)}
              </dd>
            </div>
          )}
          {signals.providerKey && (
            <div>
              <dt className="text-xs text-teal-900/60">Source</dt>
              <dd className="font-medium capitalize text-slate-800">
                {signals.providerKey}
              </dd>
            </div>
          )}
        </dl>
      )}

      {signals.state !== "NOT_ASSESSED" && signals.lastObservedAt && (
        <p className="mt-2 text-xs text-teal-900/60">
          {signals.providerKey
            ? `Location data via ${signals.providerKey}.`
            : "Location data from a connected provider."}
        </p>
      )}
    </div>
  );
}
