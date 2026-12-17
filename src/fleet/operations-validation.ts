import {
  truckVehicleTypes,
  type TruckVehicleType,
} from "../trucks/truck-type.ts";

export const driverStatuses = [
  "AVAILABLE",
  "ON_DUTY",
  "OFF_DUTY",
  "ON_LEAVE",
  "INACTIVE",
] as const;

export type DriverStatus = (typeof driverStatuses)[number];

export type DriverInput = {
  name: string;
  phone: string | null;
  licenseNumber: string | null;
  status: DriverStatus;
};

export type DeliveryStopInput = {
  reference: string | null;
  recipientName: string | null;
  destinationAddress: string;
  deliveryWindowStart: Date | null;
  deliveryWindowEnd: Date | null;
  eta: Date | null;
  requiredDriveMinutes: number | null;
};

export type LoadInput = {
  reference: string;
  customerName: string;
  pickupAddress: string;
  cargoDescription: string | null;
  weightKg: string | null;
  requiredVehicleType: TruckVehicleType | null;
  deliveries: DeliveryStopInput[];
};

export type LoadUpdateInput = {
  customerName: string;
  cargoDescription: string | null;
};

// Dispatcher-editable schedule fields for an existing delivery. All three
// are optional and match the Create Load semantics; providers may also
// write these columns through materialization.
export type DeliveryScheduleInput = {
  eta: Date | null;
  deliveryWindowStart: Date | null;
  deliveryWindowEnd: Date | null;
};

export type InputResult<T> =
  | { input: T }
  | { error: string };

function optionalText(
  formData: FormData,
  name: string,
  label: string,
  maxLength: number,
): InputResult<string | null> {
  const value = formData.get(name);
  if (value === null) return { input: null };
  if (typeof value !== "string") return { error: `Enter a valid ${label}.` };

  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    return { error: `${label} must be ${maxLength} characters or fewer.` };
  }

  return { input: trimmed || null };
}

function requiredText(
  formData: FormData,
  name: string,
  label: string,
  maxLength: number,
): InputResult<string> {
  const value = formData.get(name);
  if (typeof value !== "string") return { error: `Enter ${label}.` };

  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) {
    return { error: `Enter ${label} using no more than ${maxLength} characters.` };
  }

  return { input: trimmed };
}

function isDriverStatus(value: string): value is DriverStatus {
  return driverStatuses.some((status) => status === value);
}

export function parseDriverInput(formData: FormData): InputResult<DriverInput> {
  const name = requiredText(formData, "name", "a driver name", 120);
  if ("error" in name) return { error: name.error };

  const phone = optionalText(formData, "phone", "phone number", 40);
  if ("error" in phone) return { error: phone.error };

  const license = optionalText(
    formData,
    "licenseNumber",
    "license number",
    64,
  );
  if ("error" in license) return { error: license.error };
  const licenseNumber = license.input?.toLocaleUpperCase() ?? null;
  if (
    licenseNumber &&
    !/^[\p{L}\p{N} ._/-]{1,64}$/u.test(licenseNumber)
  ) {
    return { error: "Use letters, numbers, spaces, periods, underscores, slashes, or hyphens for the license number." };
  }

  const statusValue = formData.get("status");
  if (typeof statusValue !== "string" || !isDriverStatus(statusValue)) {
    return { error: "Select a valid driver status." };
  }

  return {
    input: {
      name: name.input,
      phone: phone.input,
      licenseNumber,
      status: statusValue,
    },
  };
}

function repeatedText(
  formData: FormData,
  name: string,
  count: number,
  label: string,
  maxLength: number,
): InputResult<Array<string | null>> {
  const values = formData.getAll(name);
  if (values.length !== count) {
    return { error: `Enter a valid ${label} for each delivery stop.` };
  }

  const result: Array<string | null> = [];
  for (const value of values) {
    if (typeof value !== "string") {
      return { error: `Enter a valid ${label} for each delivery stop.` };
    }

    const trimmed = value.trim();
    if (trimmed.length > maxLength) {
      return { error: `${label} must be ${maxLength} characters or fewer.` };
    }
    result.push(trimmed || null);
  }

  return { input: result };
}

// Dispatcher-entered required driving time, in minutes. Generous upper
// bound covering multi-day OTR lanes; zero is allowed (driver already at
// the stop). Providers never populate this field.
export const MAX_REQUIRED_DRIVE_MINUTES = 10_080;

function parseRequiredDriveMinutes(
  value: string,
): InputResult<number | null> {
  const trimmed = value.trim();
  if (!trimmed) return { input: null };
  if (!/^\d{1,5}$/.test(trimmed)) {
    return { error: "Enter required driving time as a whole number of minutes." };
  }
  const minutes = Number.parseInt(trimmed, 10);
  if (minutes > MAX_REQUIRED_DRIVE_MINUTES) {
    return {
      error: `Required driving time must be ${MAX_REQUIRED_DRIVE_MINUTES} minutes or fewer.`,
    };
  }
  return { input: minutes };
}

function repeatedOptionalInt(
  formData: FormData,
  name: string,
  count: number,
  label: string,
  parseValue: (value: string) => InputResult<number | null>,
): InputResult<Array<number | null>> {
  const values = formData.getAll(name);
  if (values.length === 0) {
    return { input: Array.from({ length: count }, () => null) };
  }
  if (values.length !== count) {
    return { error: `Enter a valid ${label} for each delivery stop.` };
  }

  const result: Array<number | null> = [];
  for (const value of values) {
    if (typeof value !== "string") {
      return { error: `Enter a valid ${label} for each delivery stop.` };
    }
    const parsed = parseValue(value);
    if ("error" in parsed) return parsed;
    result.push(parsed.input);
  }

  return { input: result };
}

export function parseDeliveryDriveTimeInput(
  formData: FormData,
): InputResult<number | null> {
  const value = formData.get("requiredDriveMinutes");
  if (value === null) return { input: null };
  if (typeof value !== "string") {
    return { error: "Enter required driving time as a whole number of minutes." };
  }
  return parseRequiredDriveMinutes(value);
}

// Dispatcher-entered vehicle requirement for assignment suitability.
// TRUXERA-owned planning data; providers never populate it. UNKNOWN is
// rejected as a requirement — it is an asset classification, not a
// dispatchable requirement.
const requiredVehicleTypeValues = truckVehicleTypes.filter(
  (type) => type !== "UNKNOWN",
);

function parseRequiredVehicleType(
  value: string,
): InputResult<TruckVehicleType | null> {
  const trimmed = value.trim();
  if (!trimmed) return { input: null };
  if (!requiredVehicleTypeValues.some((type) => type === trimmed)) {
    return { error: "Select a valid required vehicle type." };
  }
  return { input: trimmed as TruckVehicleType };
}

export function parseLoadVehicleTypeInput(
  formData: FormData,
): InputResult<TruckVehicleType | null> {
  const value = formData.get("requiredVehicleType");
  if (value === null) return { input: null };
  if (typeof value !== "string") {
    return { error: "Select a valid required vehicle type." };
  }
  return parseRequiredVehicleType(value);
}

function repeatedOptionalDateTime(
  formData: FormData,
  name: string,
  count: number,
  label: string,
): InputResult<Array<Date | null>> {
  const values = formData.getAll(name);
  if (values.length === 0) {
    return { input: Array.from({ length: count }, () => null) };
  }
  if (values.length !== count) {
    return { error: `Enter a valid ${label} for each delivery stop.` };
  }

  const result: Array<Date | null> = [];
  for (const value of values) {
    if (typeof value !== "string") {
      return { error: `Enter a valid ${label} for each delivery stop.` };
    }

    const trimmed = value.trim();
    if (!trimmed) {
      result.push(null);
      continue;
    }

    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return { error: `Enter a valid ${label} for each delivery stop.` };
    }
    result.push(parsed);
  }

  return { input: result };
}

export function parseLoadInput(formData: FormData): InputResult<LoadInput> {
  const reference = requiredText(formData, "reference", "a load reference", 64);
  if ("error" in reference) return { error: reference.error };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._/-]{0,63}$/u.test(reference.input)) {
    return { error: "Use letters, numbers, spaces, periods, underscores, slashes, or hyphens for the load reference." };
  }

  const customerName = requiredText(
    formData,
    "customerName",
    "a customer name",
    120,
  );
  if ("error" in customerName) return { error: customerName.error };

  const pickupAddress = requiredText(
    formData,
    "pickupAddress",
    "a pickup address",
    500,
  );
  if ("error" in pickupAddress) return { error: pickupAddress.error };

  const cargoDescription = optionalText(
    formData,
    "cargoDescription",
    "cargo description",
    500,
  );
  if ("error" in cargoDescription) return { error: cargoDescription.error };

  const weight = optionalText(formData, "weightKg", "load weight", 16);
  if ("error" in weight) return { error: weight.error };
  if (
    weight.input &&
    (!/^(?:\d{1,9}|1000000000)(?:\.\d{1,3})?$/.test(weight.input) ||
      Number(weight.input) <= 0 ||
      Number(weight.input) > 1_000_000_000)
  ) {
    return {
      error: "Load weight must be greater than zero and no more than 1 billion kg.",
    };
  }

  const vehicleTypeValue = formData.get("requiredVehicleType");
  if (vehicleTypeValue !== null && typeof vehicleTypeValue !== "string") {
    return { error: "Select a valid required vehicle type." };
  }
  const requiredVehicleType = parseRequiredVehicleType(
    typeof vehicleTypeValue === "string" ? vehicleTypeValue : "",
  );
  if ("error" in requiredVehicleType) {
    return { error: requiredVehicleType.error };
  }

  const destinations = formData.getAll("stopDestinationAddress");
  if (destinations.length < 1 || destinations.length > 20) {
    return { error: "Add between 1 and 20 delivery stops." };
  }

  const recipients = repeatedText(
    formData,
    "stopRecipientName",
    destinations.length,
    "recipient name",
    120,
  );
  if ("error" in recipients) return { error: recipients.error };

  const deliveryReferences = repeatedText(
    formData,
    "stopReference",
    destinations.length,
    "delivery reference",
    64,
  );
  if ("error" in deliveryReferences) {
    return { error: deliveryReferences.error };
  }

  const deliveryWindowStarts = repeatedOptionalDateTime(
    formData,
    "stopDeliveryWindowStart",
    destinations.length,
    "delivery window start",
  );
  if ("error" in deliveryWindowStarts) return { error: deliveryWindowStarts.error };

  const deliveryWindowEnds = repeatedOptionalDateTime(
    formData,
    "stopDeliveryWindowEnd",
    destinations.length,
    "delivery window end",
  );
  if ("error" in deliveryWindowEnds) return { error: deliveryWindowEnds.error };

  const etas = repeatedOptionalDateTime(
    formData,
    "stopEta",
    destinations.length,
    "ETA",
  );
  if ("error" in etas) return { error: etas.error };

  const requiredDriveMinutes = repeatedOptionalInt(
    formData,
    "stopRequiredDriveMinutes",
    destinations.length,
    "required driving time",
    parseRequiredDriveMinutes,
  );
  if ("error" in requiredDriveMinutes) {
    return { error: requiredDriveMinutes.error };
  }

  const deliveries: DeliveryStopInput[] = [];
  for (let index = 0; index < destinations.length; index += 1) {
    const destination = destinations[index];
    if (typeof destination !== "string" || !destination.trim()) {
      return { error: `Enter a destination address for stop ${index + 1}.` };
    }
    if (destination.trim().length > 500) {
      return { error: "Destination addresses must be 500 characters or fewer." };
    }

    const windowStart = deliveryWindowStarts.input[index];
    const windowEnd = deliveryWindowEnds.input[index];
    if (windowStart && windowEnd && windowEnd.getTime() < windowStart.getTime()) {
      return {
        error: `Delivery window end for stop ${index + 1} must not be before its start.`,
      };
    }

    deliveries.push({
      reference: deliveryReferences.input[index],
      recipientName: recipients.input[index],
      destinationAddress: destination.trim(),
      deliveryWindowStart: windowStart,
      deliveryWindowEnd: windowEnd,
      eta: etas.input[index],
      requiredDriveMinutes: requiredDriveMinutes.input[index],
    });
  }

  return {
    input: {
      reference: reference.input.toLocaleUpperCase(),
      customerName: customerName.input,
      pickupAddress: pickupAddress.input,
      cargoDescription: cargoDescription.input,
      weightKg: weight.input,
      requiredVehicleType: requiredVehicleType.input,
      deliveries,
    },
  };
}

function optionalDateTime(
  value: FormDataEntryValue | null,
  label: string,
): InputResult<Date | null> {
  if (value === null) return { input: null };
  if (typeof value !== "string") {
    return { error: `Enter a valid ${label}.` };
  }
  const trimmed = value.trim();
  if (!trimmed) return { input: null };
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { error: `Enter a valid ${label}.` };
  }
  return { input: parsed };
}

export function parseDeliveryScheduleInput(
  formData: FormData,
): InputResult<DeliveryScheduleInput> {
  const eta = optionalDateTime(formData.get("eta"), "ETA");
  if ("error" in eta) return { error: eta.error };

  const windowStart = optionalDateTime(
    formData.get("deliveryWindowStart"),
    "delivery window start",
  );
  if ("error" in windowStart) return { error: windowStart.error };

  const windowEnd = optionalDateTime(
    formData.get("deliveryWindowEnd"),
    "delivery window end",
  );
  if ("error" in windowEnd) return { error: windowEnd.error };

  if (
    windowStart.input &&
    windowEnd.input &&
    windowEnd.input.getTime() < windowStart.input.getTime()
  ) {
    return {
      error: "Delivery window end must not be before its start.",
    };
  }

  return {
    input: {
      eta: eta.input,
      deliveryWindowStart: windowStart.input,
      deliveryWindowEnd: windowEnd.input,
    },
  };
}

export function parseLoadUpdateInput(
  formData: FormData,
): InputResult<LoadUpdateInput> {
  const customerName = requiredText(
    formData,
    "customerName",
    "a customer name",
    120,
  );
  if ("error" in customerName) return { error: customerName.error };

  const cargoDescription = optionalText(
    formData,
    "cargoDescription",
    "cargo description",
    500,
  );
  if ("error" in cargoDescription) return { error: cargoDescription.error };

  return {
    input: {
      customerName: customerName.input,
      cargoDescription: cargoDescription.input,
    },
  };
}
