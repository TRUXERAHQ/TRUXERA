/**
 * Operational signals read model — display-only telemetry observations for
 * dispatcher surfaces (Command Center, Dispatch, Load Details).
 *
 * This module NEVER feeds back into delivery-risk.ts. It consumes the same
 * resolved VehicleMotionRead the risk engine receives and reports what the
 * telemetry honestly shows: moving/stationary state, stationary duration,
 * last observed time, and provider — or an explicit not-assessed reason when
 * data is unavailable, stale, conflicting, or lacks detail. No route
 * deviation, idle-time, or location-distance signals exist in TRUXERA data
 * and are therefore not produced here.
 */

import {
  EXTENDED_STOP_THRESHOLD_MINUTES,
  measureStationaryObservation,
  vehicleLocationSpeedMps,
  type VehicleMotionRead,
} from "./vehicle-motion.ts";

export type OperationalSignalState = "MOVING" | "STATIONARY" | "NOT_ASSESSED";

export type OperationalSignalsNotAssessedReason =
  | "NO_ACTIVE_ASSIGNMENT"
  | "NO_TELEMATICS"
  | "NO_LOCATION_DATA"
  | "STALE_DATA"
  | "CONFLICTING_DATA"
  | "INSUFFICIENT_LOCATION_DETAIL";

export type OperationalSignalsView = {
  state: OperationalSignalState;
  reason: OperationalSignalsNotAssessedReason | null;
  /** Minutes the assigned vehicle has been continuously stationary. */
  stationaryMinutes: number | null;
  /** Latest reported speed in mph, or null when not reported/assessed. */
  speedMilesPerHour: number | null;
  /** ISO timestamp of the newest resolved location observation. */
  lastObservedAt: string | null;
  providerKey: string | null;
};

const MPH_PER_MPS = 2.23694;

function notAssessed(
  reason: OperationalSignalsNotAssessedReason,
  detail: Partial<OperationalSignalsView> = {},
): OperationalSignalsView {
  return {
    state: "NOT_ASSESSED",
    reason,
    stationaryMinutes: null,
    speedMilesPerHour: null,
    lastObservedAt: null,
    providerKey: null,
    ...detail,
  };
}

/**
 * Build the operational-signals view for one delivery's assigned vehicle.
 *
 * `hasActiveAssignment` distinguishes "no vehicle is expected" from "a
 * vehicle is assigned but silent". `motion` is the resolved
 * VehicleMotionRead for the assigned truck (undefined/null when the truck
 * has no usable signal data). `now` anchors stationary-duration math.
 */
export function buildOperationalSignals(input: {
  hasActiveAssignment: boolean;
  motion: VehicleMotionRead | null | undefined;
  now: Date;
}): OperationalSignalsView {
  if (!input.hasActiveAssignment) {
    return notAssessed("NO_ACTIVE_ASSIGNMENT");
  }

  const motion = input.motion;
  if (!motion) {
    return notAssessed("NO_TELEMATICS");
  }

  const location = motion.location;
  if (!location) {
    return notAssessed("NO_LOCATION_DATA");
  }

  if (location.stale) {
    return notAssessed("STALE_DATA", {
      lastObservedAt: location.sourceTimestamp,
      providerKey: location.providerKey,
    });
  }
  if (location.conflict) {
    return notAssessed("CONFLICTING_DATA", {
      lastObservedAt: location.sourceTimestamp,
      providerKey: location.providerKey,
    });
  }

  const observation = measureStationaryObservation(motion, input.now);
  const speedMps = vehicleLocationSpeedMps(location.value);
  const speedMilesPerHour =
    speedMps === null ? null : Math.round(speedMps * MPH_PER_MPS * 10) / 10;

  if (observation.motionState === "INSUFFICIENT_DETAIL") {
    return notAssessed("INSUFFICIENT_LOCATION_DETAIL", {
      lastObservedAt: location.sourceTimestamp,
      providerKey: location.providerKey,
    });
  }

  return {
    state: observation.motionState === "MOVING" ? "MOVING" : "STATIONARY",
    reason: null,
    stationaryMinutes:
      observation.motionState === "STATIONARY"
        ? observation.stationaryMinutes
        : null,
    speedMilesPerHour,
    lastObservedAt: location.sourceTimestamp,
    providerKey: location.providerKey,
  };
}

/** Delivery statuses where an assigned vehicle is expected on active work. */
export const OPERATIONAL_SIGNALS_ACTIVE_STATUSES = new Set([
  "ASSIGNED",
  "PICKED_UP",
  "IN_TRANSIT",
]);

export type OperationalSignalCategory =
  | "EXTENDED_STOP"
  | "STATIONARY"
  | "MOVING"
  | "NO_ACTIVE_ASSIGNMENT"
  | "NO_SIGNAL_DATA";

/**
 * Coarse category used for Command Center summaries and dispatcher
 * filtering. Extended stop reuses the same 60-minute threshold constant as
 * the risk engine's extended-stop evaluator — display grouping only, never
 * a risk input.
 */
export function operationalSignalCategory(
  view: OperationalSignalsView,
): OperationalSignalCategory {
  if (view.state === "MOVING") return "MOVING";
  if (view.state === "STATIONARY") {
    return view.stationaryMinutes !== null &&
      view.stationaryMinutes >= EXTENDED_STOP_THRESHOLD_MINUTES
      ? "EXTENDED_STOP"
      : "STATIONARY";
  }
  return view.reason === "NO_ACTIVE_ASSIGNMENT"
    ? "NO_ACTIVE_ASSIGNMENT"
    : "NO_SIGNAL_DATA";
}
