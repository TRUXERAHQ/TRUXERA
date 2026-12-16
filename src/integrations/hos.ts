/**
 * Driver HOS read model — pure normalization and risk comparison.
 *
 * No framework or database imports so the node:test suite can load this
 * module directly. All functions are deterministic and side-effect free.
 *
 * Provider reality:
 * - Samsara `/fleet/hos/clocks` emits DRIVER_DUTY_STATUS with a current
 *   `status` plus remaining-duration clocks in milliseconds.
 * - Motive `hours_of_service` emits DRIVER_DUTY_STATUS with daily duration
 *   totals in seconds — historical records, NOT current remaining clocks.
 *   They are surfaced as `historical` and must never be presented as
 *   real-time remaining time.
 */

export const HOS_SIGNAL_KIND = "DRIVER_DUTY_STATUS";

export type HosDurationClocks = {
  driveRemainingMs: number | null;
  shiftRemainingMs: number | null;
  cycleRemainingMs: number | null;
  timeUntilBreakMs: number | null;
};

export type DriverHosView =
  | {
      kind: "current";
      providerKey: string;
      dutyStatus: string | null;
      clocks: HosDurationClocks;
      sourceTimestamp: string;
      stale: boolean;
      conflict: boolean;
    }
  | {
      kind: "historical";
      providerKey: string;
      date: string | null;
      totals: {
        drivingSeconds: number | null;
        onDutySeconds: number | null;
        offDutySeconds: number | null;
        sleeperSeconds: number | null;
        waitingSeconds: number | null;
      };
      sourceTimestamp: string;
      stale: boolean;
      conflict: boolean;
    }
  | { kind: "unavailable" };

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function numOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function strOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** True when the signal value carries Samsara-style current clocks. */
function isCurrentClockShape(record: Record<string, unknown>): boolean {
  return (
    strOrNull(record["status"]) !== null ||
    numOrNull(record["driveRemainingDurationMs"]) !== null ||
    numOrNull(record["shiftRemainingDurationMs"]) !== null ||
    numOrNull(record["cycleRemainingDurationMs"]) !== null
  );
}

/** True when the signal value carries Motive-style daily totals. */
function isDailyTotalsShape(record: Record<string, unknown>): boolean {
  return (
    strOrNull(record["date"]) !== null ||
    numOrNull(record["drivingDurationSeconds"]) !== null ||
    numOrNull(record["onDutyDurationSeconds"]) !== null
  );
}

/**
 * Normalize a resolved DRIVER_DUTY_STATUS signal into the dispatcher-facing
 * HOS view. Returns `unavailable` for missing/malformed values — never
 * fabricates clocks.
 */
export function normalizeDriverDutySignal(input: {
  providerKey: string;
  value: unknown;
  sourceTimestamp: string;
  stale: boolean;
  conflict: boolean;
}): DriverHosView {
  const record = asRecord(input.value);
  if (!record) return { kind: "unavailable" };

  if (isCurrentClockShape(record)) {
    return {
      kind: "current",
      providerKey: input.providerKey,
      dutyStatus: strOrNull(record["status"]),
      clocks: {
        driveRemainingMs: numOrNull(record["driveRemainingDurationMs"]),
        shiftRemainingMs: numOrNull(record["shiftRemainingDurationMs"]),
        cycleRemainingMs: numOrNull(record["cycleRemainingDurationMs"]),
        timeUntilBreakMs: numOrNull(record["timeUntilBreakDurationMs"]),
      },
      sourceTimestamp: input.sourceTimestamp,
      stale: input.stale,
      conflict: input.conflict,
    };
  }

  // TODO: Confirm Motive real-time HOS clock endpoint after partner/API
  // access is available. Until then Motive DRIVER_DUTY_STATUS values are
  // daily duration totals and must stay on the `historical` path.
  if (isDailyTotalsShape(record)) {
    return {
      kind: "historical",
      providerKey: input.providerKey,
      date: strOrNull(record["date"]),
      totals: {
        drivingSeconds: numOrNull(record["drivingDurationSeconds"]),
        onDutySeconds: numOrNull(record["onDutyDurationSeconds"]),
        offDutySeconds: numOrNull(record["offDutyDurationSeconds"]),
        sleeperSeconds: numOrNull(record["sleeperDurationSeconds"]),
        waitingSeconds: numOrNull(record["waitingDurationSeconds"]),
      },
      sourceTimestamp: input.sourceTimestamp,
      stale: input.stale,
      conflict: input.conflict,
    };
  }

  return { kind: "unavailable" };
}

/** Dispatcher-friendly duty status label; unknown values stay honest. */
export function formatDutyStatus(status: string | null): string {
  if (!status) return "Unknown";
  const normalized = status.toLowerCase().replaceAll("_", "");
  switch (normalized) {
    case "driving":
      return "Driving";
    case "onduty":
      return "On Duty";
    case "offduty":
      return "Off Duty";
    case "sleeper":
      return "Sleeper";
    case "waiting":
      return "Waiting";
    default:
      return status;
  }
}

/** Format a millisecond duration as a compact dispatcher string. */
export function formatHosDurationMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return "—";
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

/** Format a seconds duration as a compact dispatcher string. */
export function formatHosDurationSeconds(seconds: number | null): string {
  return formatHosDurationMs(seconds === null ? null : seconds * 1000);
}

/** Compact "Xm ago" / "Xh ago" freshness label for a source timestamp. */
export function formatHosFreshness(
  isoTimestamp: string,
  now: Date = new Date(),
): string {
  const then = new Date(isoTimestamp).getTime();
  if (!Number.isFinite(then)) return "unknown time";
  const minutes = Math.max(0, Math.floor((now.getTime() - then) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export type HosDriveRiskState = "CLEAR" | "AT_RISK" | "UNAVAILABLE" | "STALE";

export type HosDriveRisk = {
  state: HosDriveRiskState;
  /** Present only for AT_RISK — short dispatcher-facing explanation. */
  detail: string | null;
};

/**
 * Deterministic comparison of estimated required driving time against a
 * driver's remaining legal drive time.
 *
 * Semantics:
 * - STALE: HOS data exists but is older than the freshness window — risk is
 *   never computed from stale clocks.
 * - UNAVAILABLE: no usable HOS clocks or no valid required driving time.
 * - AT_RISK: driveRemaining <= requiredDrivingTime — equal counts as at
 *   risk because it leaves zero margin.
 * - CLEAR: driveRemaining > requiredDrivingTime.
 */
export function evaluateHosDriveRisk(input: {
  hos: DriverHosView;
  requiredDrivingTimeMs: number | null | undefined;
}): HosDriveRisk {
  const { hos, requiredDrivingTimeMs } = input;

  if (requiredDrivingTimeMs === null || requiredDrivingTimeMs === undefined) {
    return { state: "UNAVAILABLE", detail: null };
  }
  if (!Number.isFinite(requiredDrivingTimeMs) || requiredDrivingTimeMs < 0) {
    return { state: "UNAVAILABLE", detail: null };
  }

  if (hos.kind === "unavailable" || hos.kind === "historical") {
    return { state: "UNAVAILABLE", detail: null };
  }
  if (hos.stale) {
    return { state: "STALE", detail: null };
  }

  const remaining = hos.clocks.driveRemainingMs;
  if (remaining === null) {
    return { state: "UNAVAILABLE", detail: null };
  }
  if (remaining < 0) {
    return { state: "UNAVAILABLE", detail: null };
  }

  if (requiredDrivingTimeMs === 0) {
    return { state: "CLEAR", detail: null };
  }

  if (remaining <= requiredDrivingTimeMs) {
    return {
      state: "AT_RISK",
      detail:
        `Driver has ${formatHosDurationMs(remaining)} of driving time ` +
        `remaining; this delivery requires approximately ` +
        `${formatHosDurationMs(requiredDrivingTimeMs)} of driving. ` +
        `Review recovery.`,
    };
  }

  return { state: "CLEAR", detail: null };
}
