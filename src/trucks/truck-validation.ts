import {
  truckVehicleTypes,
  type TruckVehicleType,
} from "./truck-type.ts";

export const truckStatuses = [
  "AVAILABLE",
  "ON_ROUTE",
  "MAINTENANCE",
  "OUT_OF_SERVICE",
] as const;

export type TruckStatus = (typeof truckStatuses)[number];

export type TruckInput = {
  unitNumber: string;
  vin: string | null;
  capacityKg: string | null;
  status: TruckStatus;
  currentLocation: string | null;
  vehicleType: TruckVehicleType | null;
  make: string | null;
  model: string | null;
  year: number | null;
  licensePlate: string | null;
};

export type TruckInputResult =
  | { input: TruckInput; error?: never }
  | { input?: never; error: string };

function isTruckStatus(value: string): value is TruckStatus {
  return truckStatuses.some((status) => status === value);
}

export function parseTruckInput(formData: FormData): TruckInputResult {
  const unitNumberValue = formData.get("unitNumber");
  if (typeof unitNumberValue !== "string") {
    return { error: "Enter a unit number." };
  }

  const unitNumber = unitNumberValue.trim().toLocaleUpperCase();
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,31}$/u.test(unitNumber)) {
    return {
      error:
        "Use 1–32 letters, numbers, spaces, periods, underscores, or hyphens for the unit number.",
    };
  }

  const vinValue = formData.get("vin");
  if (vinValue !== null && typeof vinValue !== "string") {
    return { error: "Enter a valid VIN." };
  }
  const vin = vinValue?.trim().toLocaleUpperCase() ?? "";
  if (vin && !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
    return { error: "Enter a valid 17-character VIN, or leave it blank." };
  }

  const capacityValue = formData.get("capacityKg");
  if (capacityValue !== null && typeof capacityValue !== "string") {
    return { error: "Enter a valid capacity in kilograms." };
  }
  const capacityText = capacityValue?.trim() ?? "";
  if (
    capacityText &&
    (!/^(?:\d{1,9}|1000000000)(?:\.\d{1,3})?$/.test(capacityText) ||
      Number(capacityText) <= 0 ||
      Number(capacityText) > 1_000_000_000)
  ) {
    return {
      error: "Capacity must be greater than zero and no more than 1 billion kg.",
    };
  }

  const statusValue = formData.get("status");
  if (
    typeof statusValue !== "string" ||
    !isTruckStatus(statusValue)
  ) {
    return { error: "Select a valid truck status." };
  }

  const locationValue = formData.get("currentLocation");
  if (locationValue !== null && typeof locationValue !== "string") {
    return { error: "Enter a valid current location." };
  }
  const location = locationValue?.trim() ?? "";
  if (location.length > 200) {
    return { error: "Current location must be 200 characters or fewer." };
  }

  const vehicleTypeValue = formData.get("vehicleType");
  if (vehicleTypeValue !== null && typeof vehicleTypeValue !== "string") {
    return { error: "Select a valid vehicle type." };
  }
  const vehicleTypeText = vehicleTypeValue?.trim() ?? "";
  if (
    vehicleTypeText &&
    !truckVehicleTypes.some((type) => type === vehicleTypeText)
  ) {
    return { error: "Select a valid vehicle type." };
  }

  const textField = (
    name: string,
    max: number,
    label: string,
  ): { text: string; error?: never } | { text?: never; error: string } => {
    const value = formData.get(name);
    if (value !== null && typeof value !== "string") {
      return { error: `Enter a valid ${label}.` };
    }
    const text = value?.trim() ?? "";
    if (text.length > max) {
      return { error: `${label} must be ${max} characters or fewer.` };
    }
    return { text };
  };
  const make = textField("make", 80, "make");
  if (make.error) return { error: make.error };
  const model = textField("model", 80, "model");
  if (model.error) return { error: model.error };
  const licensePlate = textField("licensePlate", 20, "license plate");
  if (licensePlate.error) return { error: licensePlate.error };

  const yearValue = formData.get("year");
  if (yearValue !== null && typeof yearValue !== "string") {
    return { error: "Enter a valid model year." };
  }
  const yearText = yearValue?.trim() ?? "";
  let year: number | null = null;
  if (yearText) {
    if (!/^\d{4}$/.test(yearText)) {
      return { error: "Enter a four-digit model year, or leave it blank." };
    }
    year = Number.parseInt(yearText, 10);
  }

  return {
    input: {
      unitNumber,
      vin: vin || null,
      capacityKg: capacityText || null,
      status: statusValue,
      currentLocation: location || null,
      vehicleType: (vehicleTypeText || null) as TruckVehicleType | null,
      make: make.text || null,
      model: model.text || null,
      year,
      licensePlate: (licensePlate.text ?? "").toUpperCase() || null,
    },
  };
}
