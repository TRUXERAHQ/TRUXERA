import type {
  OperationalDriverFields,
  OperationalEntityMapper,
  OperationalTruckFields,
} from "./types.ts";
import { normalizeTruckVehicleType } from "../../trucks/truck-type.ts";

/**
 * Providers whose vehicle payloads carry a driver↔vehicle pairing that
 * TRUXERA syncs into ProviderVehicleAssignment. Providers absent from
 * this set (e.g. Samsara) never produce assignment rows — UI must say
 * "unavailable" rather than "unassigned" for them.
 */
export const PROVIDER_VEHICLE_ASSIGNMENT_SOURCES: ReadonlySet<string> =
  new Set(["motive"]);

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function yearValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Shared provider-vehicle detail fields present in both fleet payloads. */
function sharedTruckDetails(payload: Record<string, unknown>) {
  const vehicleType = normalizeTruckVehicleType(
    str(payload.vehicleType) ?? str(payload.vehicle_type),
  );
  return {
    make: str(payload.make),
    model: str(payload.model),
    year: yearValue(payload.year),
    licensePlate: str(payload.licensePlate),
    vehicleType,
  };
}

/**
 * Samsara fleet mapper: TRUCK/DRIVER external records → operational
 * fields. Unit number comes from the vehicle `name` (the fleet's
 * unit-number convention, same key the fleet entity extractor uses);
 * drivers carry name/phone/licenseNumber when Samsara returns them.
 * TRUXERA-owned attributes (status, capacity, location) are never mapped.
 * Samsara's vehicle payload carries no driver assignment, so no
 * provider-assignment field is produced here.
 */
export const samsaraFleetMapper: OperationalEntityMapper = {
  mapTruck(payload): OperationalTruckFields | null {
    const unitNumber = str(payload.name);
    if (!unitNumber) return null;
    return {
      unitNumber,
      vin: str(payload.vin),
      ...sharedTruckDetails(payload),
    };
  },
  mapDriver(payload): OperationalDriverFields | null {
    const name = str(payload.name);
    if (!name) return null;
    return {
      name,
      phone: str(payload.phone),
      licenseNumber: str(payload.licenseNumber),
    };
  },
};

/**
 * Motive fleet mapper: TRUCK/DRIVER external records → operational
 * fields. Unit number comes from the vehicle `number` (same key the
 * fleet entity extractor uses); drivers carry name/phone/licenseNumber
 * when Motive returns them. `status` maps to providerStatus — the
 * provider's own vehicle state, never TRUXERA's operational status.
 */
export const motiveFleetMapper: OperationalEntityMapper = {
  mapTruck(payload): OperationalTruckFields | null {
    const unitNumber = str(payload.number);
    if (!unitNumber) return null;
    return {
      unitNumber,
      vin: str(payload.vin),
      ...sharedTruckDetails(payload),
      providerStatus: str(payload.status),
    };
  },
  mapDriver(payload): OperationalDriverFields | null {
    const name = str(payload.name);
    if (!name) return null;
    return {
      name,
      phone: str(payload.phone),
      licenseNumber: str(payload.licenseNumber),
    };
  },
};
