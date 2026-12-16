import { IntegrationError } from "../errors.ts";
import type { ConnectorSignal } from "../connector.ts";
import type { NormalizedEntity } from "../normalize.ts";
import type { FleetEntityExtractor } from "../signals/entity-link.ts";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function bool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

/** Motive ids are numeric; normalize them to stable string external ids. */
function idString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function pickPresent<T extends Record<string, unknown>>(
  source: Record<string, unknown> | null,
  fields: Record<string, (v: unknown) => unknown>,
): T {
  const out: Record<string, unknown> = {};
  if (!source) return out as T;
  for (const [key, pick] of Object.entries(fields)) {
    const value = pick(source[key]);
    if (value !== null && value !== undefined) out[key] = value;
  }
  return out as T;
}

/** Unwrap Motive's per-endpoint list envelopes ({vehicles:[{vehicle:{…}}]}). */
export function unwrapMotiveItems(
  body: unknown,
  key: string,
  what: string,
): unknown[] {
  const record = asRecord(body);
  const list = record?.[key];
  if (!Array.isArray(list)) {
    throw new IntegrationError(
      "INVALID_PAYLOAD",
      `Motive ${what} response is missing a "${key}" array.`,
    );
  }
  return list;
}

/** Unwrap the single nested record inside a Motive list entry. */
export function unwrapMotiveEntry(
  raw: unknown,
  key: string,
): Record<string, unknown> | null {
  const wrapper = asRecord(raw);
  return wrapper ? asRecord(wrapper[key]) : null;
}

/**
 * Vehicle entry → TRUCK external record. Only present fields are kept.
 *
 * `current_driver` / `permanent_driver` are Motive's provider-reported
 * driver pairing. `currentDriverId` is emitted whenever the key exists in
 * the payload — including an explicit null, which means "provider reports
 * this vehicle unassigned" and must clear any stored pairing downstream.
 * An absent key means the field was not returned and changes nothing.
 */
export function mapMotiveVehicle(raw: unknown): NormalizedEntity {
  const vehicle = unwrapMotiveEntry(raw, "vehicle");
  const id = vehicle ? idString(vehicle["id"]) : null;
  if (!vehicle || !id) {
    throw new IntegrationError(
      "MAPPING_FAILURE",
      "Motive vehicle is missing a stable id.",
    );
  }
  const data = pickPresent(vehicle, {
    number: str,
    vin: str,
    make: str,
    model: str,
    year: (v) => str(v) ?? num(v),
    status: str,
    ifta: bool,
    licensePlate: (v) =>
      str(vehicle["license_plate_number"]) ??
      str(vehicle["licensePlateNumber"]) ??
      str(v),
    licensePlateState: (v) =>
      str(vehicle["license_plate_state"]) ?? str(v),
    vehicleType: (v) =>
      str(vehicle["vehicle_type"]) ??
      str(vehicle["vehicleType"]) ??
      str(vehicle["body_type"]) ??
      str(v),
  });
  if ("current_driver" in vehicle) {
    const current = asRecord(vehicle["current_driver"]);
    data["currentDriverId"] = current ? idString(current["id"]) : null;
  }
  if ("permanent_driver" in vehicle) {
    const permanent = asRecord(vehicle["permanent_driver"]);
    data["permanentDriverId"] = permanent ? idString(permanent["id"]) : null;
  }
  return {
    kind: "TRUCK",
    externalId: id,
    data,
  };
}

/**
 * User entry → DRIVER external record. Motive returns all company users on
 * /v1/users; callers filter to role === "driver" before mapping. Only
 * present fields are kept.
 */
export function mapMotiveDriver(raw: unknown): NormalizedEntity {
  const user = unwrapMotiveEntry(raw, "user");
  const id = user ? idString(user["id"]) : null;
  if (!user || !id) {
    throw new IntegrationError(
      "MAPPING_FAILURE",
      "Motive user is missing a stable id.",
    );
  }
  const firstName = str(user["first_name"]);
  const lastName = str(user["last_name"]);
  const name = [firstName, lastName].filter(Boolean).join(" ") || null;
  return {
    kind: "DRIVER",
    externalId: id,
    data: pickPresent(user, {
      name: () => name,
      firstName: (v) => str(user["first_name"]) ?? str(v),
      lastName: (v) => str(user["last_name"]) ?? str(v),
      email: str,
      phone: str,
      role: str,
      status: str,
      licenseNumber: (v) =>
        str(user["license_number"]) ?? str(user["licenseNumber"]) ?? str(v),
    }),
  };
}

/** True when a Motive user entry is a driver. */
export function isMotiveDriverEntry(raw: unknown): boolean {
  const user = unwrapMotiveEntry(raw, "user");
  return user !== null && str(user["role"]) === "driver";
}

function validCoordinate(lat: number | null, lon: number | null) {
  return (
    lat !== null &&
    lon !== null &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/**
 * vehicle_locations list entries → VEHICLE_LOCATION signals.
 *
 * Documented shape: each entry wraps a `vehicle` object whose
 * `current_location` carries `lat`, `lon`, `located_at`, `kph`,
 * `vehicle_state`, `bearing`, and a human-readable `current_location`
 * address string. Entries without a vehicle id, coordinates, or a
 * `located_at` timestamp are skipped — nothing is fabricated.
 */
export function extractMotiveLocationSignals(
  entries: unknown[],
): ConnectorSignal[] {
  const signals: ConnectorSignal[] = [];

  for (const raw of entries) {
    const vehicle = unwrapMotiveEntry(raw, "vehicle");
    if (!vehicle) continue;
    const vehicleId = idString(vehicle["id"]);
    const location = asRecord(vehicle["current_location"]);
    if (!vehicleId || !location) continue;

    const time = str(location["located_at"]);
    const latitude = num(location["lat"]);
    const longitude = num(location["lon"]);
    if (!time || !validCoordinate(latitude, longitude)) continue;

    const city = str(location["city"]);
    const state = str(location["state"]);
    const place =
      str(location["current_location"]) ??
      ([city, state].filter(Boolean).join(", ") || null);

    const value = pickPresent(location, {
      latitude: () => num(location["lat"]),
      longitude: () => num(location["lon"]),
      speedKph: () => num(location["kph"]),
      headingDegrees: () => num(location["bearing"]),
      vehicleState: () => str(location["vehicle_state"]),
      address: () => place,
    });
    signals.push({
      subjectKind: "TRUCK",
      subjectExternalId: vehicleId,
      signalKind: "VEHICLE_LOCATION",
      value,
      provenance: "SOURCE_FACT",
      sourceTimestamp: time,
      eventId: `motive:locations:${vehicleId}:${time}`,
      dedupeKey: `${vehicleId}|VEHICLE_LOCATION|${time}`,
    });
  }

  return signals;
}

/**
 * hours_of_service entries → DRIVER_DUTY_STATUS signals.
 *
 * Documented shape: each entry wraps an `hours_of_service` object with a
 * `date` and duty-duration totals in seconds plus a nested `driver`
 * object. The record carries no current-status string, so the signal
 * value reports the recorded durations honestly under the driver's id.
 * `observedAt` is the honest observation time (the provider response
 * carries no per-record observation timestamp beyond `date`).
 */
export function extractMotiveHosSignals(
  entries: unknown[],
  observedAt: string,
): ConnectorSignal[] {
  const signals: ConnectorSignal[] = [];

  for (const raw of entries) {
    const record = unwrapMotiveEntry(raw, "hours_of_service");
    if (!record) continue;
    const driver = asRecord(record["driver"]);
    const driverId = driver ? idString(driver["id"]) : null;
    const date = str(record["date"]);
    if (!driverId || !date) continue;

    const value = pickPresent(record, {
      date: str,
      drivingDurationSeconds: () => num(record["driving_duration"]),
      onDutyDurationSeconds: () => num(record["on_duty_duration"]),
      offDutyDurationSeconds: () => num(record["off_duty_duration"]),
      sleeperDurationSeconds: () => num(record["sleeper_duration"]),
      waitingDurationSeconds: () => num(record["waiting_duration"]),
    });

    signals.push({
      subjectKind: "DRIVER",
      subjectExternalId: driverId,
      signalKind: "DRIVER_DUTY_STATUS",
      value,
      provenance: "SOURCE_FACT",
      sourceTimestamp: observedAt,
      eventId: `motive:hos:${driverId}:${date}`,
      dedupeKey: `${driverId}|DRIVER_DUTY_STATUS|${date}`,
    });
  }

  return signals;
}

/**
 * Deterministic Motive fleet-entity matcher. Vehicles match TRUXERA
 * Trucks by fleet `number` (the unit-number convention) with VIN fallback;
 * drivers match by `licenseNumber` only when Motive actually returns one —
 * no fuzzy matching, no invented fields.
 */
export const motiveFleetEntityExtractor: FleetEntityExtractor = ({
  entityKind,
  payload,
}) => {
  if (entityKind === "TRUCK") {
    return {
      kind: "TRUCK",
      unitNumber: str(payload["number"]),
      vin: str(payload["vin"]),
    };
  }
  if (entityKind === "DRIVER") {
    return { kind: "DRIVER", licenseNumber: str(payload["licenseNumber"]) };
  }
  return null;
};
