/**
 * Vehicle motion read model — pure normalization and extended-stop
 * evaluation for operational risk.
 *
 * No framework or database imports so the node:test suite can load this
 * module directly. All functions are deterministic and side-effect free.
 *
 * Provider reality:
 * - Samsara VEHICLE_LOCATION carries `speedMilesPerHour`.
 * - Motive VEHICLE_LOCATION carries `speedKph`.
 * - VEHICLE_MOTION_STATE exists only for Samsara and its `engineState`
 *   vocabulary is provider-specific, so stopped detection relies solely on
 *   reported speed — the one field both providers normalize honestly.
 * - There is no planned/expected stop duration in TRUXERA data, so the
 *   extended-stop check uses a fixed deterministic threshold against
 *   schedule impact rather than a planned dwell comparison.
 */

export const EXTENDED_STOP_THRESHOLD_MINUTES = 60;
export const STATIONARY_GAP_TOLERANCE_MINUTES = 45;
export const STATIONARY_SPEED_MAX_MPS = 0.5;
export const MIN_STATIONARY_EVIDENCE_MINUTES = 15;

const assessableStatuses = new Set(["PICKED_UP", "IN_TRANSIT"]);

export type VehicleMotionLocationView = {
  value: unknown;
  sourceTimestamp: string;
  stale: boolean;
  conflict: boolean;
  providerKey: string;
};

export type VehicleMotionSample = {
  value: unknown;
  sourceTimestamp: string;
};

/**
 * Per-truck resolved vehicle motion data produced by the Prisma read
 * layer. `location` is the policy-resolved latest VEHICLE_LOCATION signal;
 * `locationSamples` is the recent (newest-first) VEHICLE_LOCATION history
 * used to measure how long the vehicle has been continuously stationary.
 */
export type VehicleMotionRead = {
  truckId: string;
  location: VehicleMotionLocationView | null;
  locationSamples: VehicleMotionSample[];
};

export type ExtendedStopNotAssessedReason =
  | "NO_TELEMATICS"
  | "NO_LOCATION_DATA"
  | "STALE_DATA"
  | "CONFLICTING_DATA"
  | "INSUFFICIENT_LOCATION_DETAIL"
  | "NOT_APPLICABLE_STATUS";

export type ExtendedStopAssessment = {
  state:
    | "NOT_ASSESSED"
    | "MOVING"
    | "WITHIN_EXPECTATION"
    | "EXTENDED";
  reason: ExtendedStopNotAssessedReason | null;
  /** Elapsed minutes since the first contiguous stationary observation. */
  stationaryMinutes: number | null;
  /** Span actually covered by contiguous stationary samples. */
  observedStationaryMinutes: number | null;
  stationarySampleCount: number;
  lastObservedAt: string | null;
  providerKey: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function numOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Reported speed in m/s, or null when the provider did not return a
 * usable speed. Samsara reports `speedMilesPerHour`; Motive reports
 * `speedKph`. Nothing is fabricated for either.
 */
export function vehicleLocationSpeedMps(value: unknown): number | null {
  const record = asRecord(value);
  if (!record) return null;
  const mph = numOrNull(record["speedMilesPerHour"]);
  if (mph !== null) return mph * 0.44704;
  const kph = numOrNull(record["speedKph"]);
  if (kph !== null) return kph / 3.6;
  return null;
}

function stationaryRun(
  samples: VehicleMotionSample[],
): { stationarySinceMs: number; observedMs: number; count: number } | null {
  const usable = samples
    .map((sample) => ({
      ms: new Date(sample.sourceTimestamp).getTime(),
      speed: vehicleLocationSpeedMps(sample.value),
    }))
    .filter((sample) => Number.isFinite(sample.ms))
    .sort((a, b) => b.ms - a.ms);

  if (usable.length === 0) return null;
  if (usable[0].speed === null || usable[0].speed > STATIONARY_SPEED_MAX_MPS) {
    return null;
  }

  const gapMs = STATIONARY_GAP_TOLERANCE_MINUTES * 60000;
  let oldest = usable[0].ms;
  const newest = usable[0].ms;
  let previous = usable[0].ms;
  let count = 1;
  for (let index = 1; index < usable.length; index += 1) {
    const sample = usable[index];
    if (previous - sample.ms > gapMs) break;
    if (sample.speed === null || sample.speed > STATIONARY_SPEED_MAX_MPS) break;
    oldest = sample.ms;
    previous = sample.ms;
    count += 1;
  }

  return {
    stationarySinceMs: oldest,
    observedMs: newest - oldest,
    count,
  };
}

/**
 * Deterministic extended-stop assessment for one delivery's assigned
 * truck.
 *
 * Semantics:
 * - NOT_APPLICABLE_STATUS: the delivery has not been picked up; a parked
 *   truck before pickup is expected and is never flagged.
 * - NO_TELEMATICS / NO_LOCATION_DATA / STALE_DATA / CONFLICTING_DATA /
 *   INSUFFICIENT_LOCATION_DETAIL: required vehicle data is unavailable,
 *   stale, conflicting, or lacks speed — the check is not assessed rather
 *   than guessed.
 * - MOVING: the newest usable location sample reports motion.
 * - WITHIN_EXPECTATION: continuously stationary below the threshold.
 * - EXTENDED: continuously stationary at or beyond the threshold.
 *
 * Stationary time is measured from the oldest contiguous stationary
 * sample to `now`; the observed span covers only the samples themselves,
 * so short sync gaps cannot fabricate a long stop.
 */
export type StationaryObservation = {
  motionState: "MOVING" | "STATIONARY" | "INSUFFICIENT_DETAIL";
  stationaryMinutes: number | null;
  observedStationaryMinutes: number | null;
  stationarySampleCount: number;
  lastObservedAt: string | null;
};

/**
 * Status-independent stationary/motion measurement for a truck's resolved
 * location view. Unlike evaluateExtendedStop this applies no delivery-status
 * gate — it reports what the telemetry shows so non-risk consumers (e.g.
 * operational signals) can display it honestly. Callers must pass a motion
 * read whose `location` is present, non-stale, and non-conflicting.
 */
export function measureStationaryObservation(
  motion: VehicleMotionRead,
  now: Date,
): StationaryObservation {
  const location = motion.location;
  const lastObservedAt = location?.sourceTimestamp ?? null;

  const samples =
    motion.locationSamples.length > 0
      ? motion.locationSamples
      : location
        ? [{ value: location.value, sourceTimestamp: location.sourceTimestamp }]
        : [];

  const run = stationaryRun(samples);
  if (!run) {
    const newestSpeed = location ? vehicleLocationSpeedMps(location.value) : null;
    if (newestSpeed === null) {
      return {
        motionState: "INSUFFICIENT_DETAIL",
        stationaryMinutes: null,
        observedStationaryMinutes: null,
        stationarySampleCount: 0,
        lastObservedAt,
      };
    }
    return {
      motionState: "MOVING",
      stationaryMinutes: null,
      observedStationaryMinutes: null,
      stationarySampleCount: 0,
      lastObservedAt,
    };
  }

  return {
    motionState: "STATIONARY",
    stationaryMinutes: Math.max(
      0,
      Math.round((now.getTime() - run.stationarySinceMs) / 60000),
    ),
    observedStationaryMinutes: Math.round(run.observedMs / 60000),
    stationarySampleCount: run.count,
    lastObservedAt,
  };
}

export function evaluateExtendedStop(input: {
  delivery: {
    status: string;
    eta: Date | null;
    deliveryWindowEnd: Date | null;
  };
  motion: VehicleMotionRead | null;
  now: Date;
}): ExtendedStopAssessment {
  const base = {
    stationaryMinutes: null,
    observedStationaryMinutes: null,
    stationarySampleCount: 0,
    lastObservedAt: null,
    providerKey: null,
  };

  if (!assessableStatuses.has(input.delivery.status)) {
    return {
      ...base,
      state: "NOT_ASSESSED",
      reason: "NOT_APPLICABLE_STATUS",
    };
  }

  const motion = input.motion;
  if (!motion) {
    return { ...base, state: "NOT_ASSESSED", reason: "NO_TELEMATICS" };
  }
  const location = motion.location;
  if (!location) {
    return { ...base, state: "NOT_ASSESSED", reason: "NO_LOCATION_DATA" };
  }
  if (location.stale) {
    return {
      ...base,
      state: "NOT_ASSESSED",
      reason: "STALE_DATA",
      lastObservedAt: location.sourceTimestamp,
      providerKey: location.providerKey,
    };
  }
  if (location.conflict) {
    return {
      ...base,
      state: "NOT_ASSESSED",
      reason: "CONFLICTING_DATA",
      lastObservedAt: location.sourceTimestamp,
      providerKey: location.providerKey,
    };
  }

  const observation = measureStationaryObservation(motion, input.now);
  const detail = {
    stationaryMinutes: observation.stationaryMinutes,
    observedStationaryMinutes: observation.observedStationaryMinutes,
    stationarySampleCount: observation.stationarySampleCount,
    lastObservedAt: observation.lastObservedAt,
    providerKey: location.providerKey,
  };

  if (observation.motionState === "INSUFFICIENT_DETAIL") {
    return {
      ...base,
      state: "NOT_ASSESSED",
      reason: "INSUFFICIENT_LOCATION_DETAIL",
      lastObservedAt: location.sourceTimestamp,
      providerKey: location.providerKey,
    };
  }
  if (observation.motionState === "MOVING") {
    return {
      ...base,
      state: "MOVING",
      reason: null,
      lastObservedAt: location.sourceTimestamp,
      providerKey: location.providerKey,
    };
  }

  if (
    observation.stationaryMinutes !== null &&
    observation.stationaryMinutes >= EXTENDED_STOP_THRESHOLD_MINUTES
  ) {
    return { ...detail, state: "EXTENDED", reason: null };
  }
  return { ...detail, state: "WITHIN_EXPECTATION", reason: null };
}
