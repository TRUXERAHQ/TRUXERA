import type {
  OperationalDriverFields,
  OperationalEntityMapper,
  OperationalTruckFields,
} from "./types.ts";

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Samsara fleet mapper: TRUCK/DRIVER external records → operational
 * fields. Unit number comes from the vehicle `name` (the fleet's
 * unit-number convention, same key the fleet entity extractor uses);
 * drivers carry name/phone/licenseNumber when Samsara returns them.
 * TRUXERA-owned attributes (status, capacity, location) are never mapped.
 */
export const samsaraFleetMapper: OperationalEntityMapper = {
  mapTruck(payload): OperationalTruckFields | null {
    const unitNumber = str(payload.name);
    if (!unitNumber) return null;
    return { unitNumber, vin: str(payload.vin) };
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
 * when Motive returns them.
 */
export const motiveFleetMapper: OperationalEntityMapper = {
  mapTruck(payload): OperationalTruckFields | null {
    const unitNumber = str(payload.number);
    if (!unitNumber) return null;
    return { unitNumber, vin: str(payload.vin) };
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
