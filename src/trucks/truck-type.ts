/**
 * Normalized vehicle classification for TRUXERA Trucks.
 *
 * Providers do not return a standardized vehicle type on the endpoints
 * TRUXERA consumes today, so `vehicleType` is primarily a TRUXERA-owned
 * fleet attribute. When a provider payload does carry a type-like value,
 * normalizeTruckType maps it into this small taxonomy; the raw provider
 * value remains preserved in the ExternalRecord payload.
 */
export const truckVehicleTypes = [
  "TRACTOR",
  "BOX_TRUCK",
  "STRAIGHT_TRUCK",
  "VAN",
  "PICKUP",
  "OTHER",
  "UNKNOWN",
] as const;

export type TruckVehicleType = (typeof truckVehicleTypes)[number];

export function isTruckVehicleType(value: string): value is TruckVehicleType {
  return truckVehicleTypes.some((type) => type === value);
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[_\-./]+/g, " ").trim();
}

/**
 * Map a free-form provider/manual vehicle type into the TRUXERA taxonomy.
 * Returns null for absent/empty input (missing stays missing — never
 * fabricated), UNKNOWN for a non-empty value that matches nothing.
 */
export function normalizeTruckVehicleType(
  value: unknown,
): TruckVehicleType | null {
  if (typeof value !== "string") return null;
  const key = normalizeKey(value);
  if (!key) return null;

  if (
    /\b(tractor|semi|semitrailer|bobtail|day ?cab|long ?haul|fifth ?wheel)\b/.test(
      key,
    )
  ) {
    return "TRACTOR";
  }
  if (/\bbox\b/.test(key) && /truck|van|body|vehicle|cargo/.test(key)) {
    return "BOX_TRUCK";
  }
  if (/\bstraight\b/.test(key)) return "STRAIGHT_TRUCK";
  if (/\bpick\s?up\b|\bpickup\b/.test(key)) return "PICKUP";
  if (/\bvan\b/.test(key)) return "VAN";
  return "UNKNOWN";
}

export function formatTruckVehicleType(value: string | null | undefined) {
  if (!value || !isTruckVehicleType(value)) return "Not recorded";
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
