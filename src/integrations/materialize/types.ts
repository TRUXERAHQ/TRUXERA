import type { ExternalEntityKind } from "../types.ts";
import type { ExternalRef } from "../identity.ts";

export type OperationalLoadFields = {
  reference: string;
  customerName: string | null;
  pickupAddress: string | null;
  pickupWindowStart: string | null;
  pickupWindowEnd: string | null;
};

export type OperationalDeliveryFields = {
  orderExternalId: string;
  destinationAddress: string | null;
  deliveryWindowStart: string | null;
  deliveryWindowEnd: string | null;
  eta: string | null;
  stopSortKey: number | null;
};

export type OperationalTruckFields = {
  unitNumber: string | null;
  vin: string | null;
  make?: string | null;
  model?: string | null;
  year?: number | null;
  licensePlate?: string | null;
  vehicleType?: string | null;
  providerStatus?: string | null;
};

export type OperationalDriverFields = {
  name: string | null;
  phone: string | null;
  licenseNumber: string | null;
};

export type OperationalEntityMapper = {
  mapLoad?(payload: Record<string, unknown>): OperationalLoadFields | null;
  mapDelivery?(
    payload: Record<string, unknown>,
  ): OperationalDeliveryFields | null;
  mapTruck?(payload: Record<string, unknown>): OperationalTruckFields | null;
  mapDriver?(
    payload: Record<string, unknown>,
  ): OperationalDriverFields | null;
};

export type MaterializeRecordRef = ExternalRef & {
  recordId: string;
  previousPayload: string | null;
};

export type MaterializeRepository = {
  findExternalRecord(ref: {
    organizationId: string;
    integrationId: string;
    providerKey: string;
    entityKind: ExternalEntityKind;
    externalId: string;
  }): Promise<{
    id: string;
    internalKind: string | null;
    internalId: string | null;
    payload: string | null;
    lastSyncedAt?: Date | string | null;
  } | null>;

  findLoadById(input: {
    organizationId: string;
    id: string;
  }): Promise<Record<string, unknown> | null>;

  findLoadByReference(input: {
    organizationId: string;
    reference: string;
  }): Promise<{ id: string } | null>;

  createLoad(input: {
    organizationId: string;
    fields: OperationalLoadFields;
  }): Promise<{ id: string }>;

  updateLoadFields(input: {
    organizationId: string;
    id: string;
    fields: Partial<OperationalLoadFields>;
  }): Promise<void>;

  findDeliveryById(input: {
    organizationId: string;
    id: string;
  }): Promise<Record<string, unknown> | null>;

  findTruckById(input: {
    organizationId: string;
    id: string;
  }): Promise<Record<string, unknown> | null>;

  findTruckByUnitNumber(input: {
    organizationId: string;
    unitNumber: string;
  }): Promise<{ id: string } | null>;

  findTruckByVin(input: {
    organizationId: string;
    vin: string;
  }): Promise<{ id: string } | null>;

  createTruck(input: {
    organizationId: string;
    fields: OperationalTruckFields;
  }): Promise<{ id: string }>;

  updateTruckFields(input: {
    organizationId: string;
    id: string;
    fields: Partial<OperationalTruckFields>;
  }): Promise<void>;

  findDriverById(input: {
    organizationId: string;
    id: string;
  }): Promise<Record<string, unknown> | null>;

  findDriverByLicenseNumber(input: {
    organizationId: string;
    licenseNumber: string;
  }): Promise<{ id: string } | null>;

  createDriver(input: {
    organizationId: string;
    fields: OperationalDriverFields;
  }): Promise<{ id: string }>;

  updateDriverFields(input: {
    organizationId: string;
    id: string;
    fields: Partial<OperationalDriverFields>;
  }): Promise<void>;

  /**
   * Provider-reported driver↔vehicle pairing. `driverId` is the resolved
   * internal Driver id; pass null driver fields are never accepted —
   * callers clear via clearProviderVehicleAssignment instead.
   */
  upsertProviderVehicleAssignment(input: {
    organizationId: string;
    integrationId: string;
    providerKey: string;
    truckId: string;
    driverId: string;
    externalVehicleId: string;
    externalDriverId: string;
    observedAt: string;
  }): Promise<void>;

  clearProviderVehicleAssignment(input: {
    organizationId: string;
    integrationId: string;
    truckId: string;
  }): Promise<void>;

  createDelivery(input: {
    organizationId: string;
    loadId: string;
    stopNumber: number;
    fields: OperationalDeliveryFields;
  }): Promise<{ id: string }>;

  updateDeliveryFields(input: {
    organizationId: string;
    id: string;
    fields: Partial<OperationalDeliveryFields>;
  }): Promise<void>;

  maxDeliveryStopNumber(input: {
    organizationId: string;
    loadId: string;
  }): Promise<number>;

  linkExternalRecord(input: {
    organizationId: string;
    recordId: string;
    internalKind: "Load" | "Delivery" | "Truck" | "Driver";
    internalId: string;
  }): Promise<void>;

  recordEvent(input: {
    organizationId: string;
    integrationId: string;
    kind: "EXTERNAL_RECORD_MAPPED" | "EXTERNAL_RECORD_MAPPING_FAILED";
    message: string;
    metadata: Record<string, unknown>;
  }): Promise<void>;

  transaction?<T>(
    fn: (repo: MaterializeRepository) => Promise<T>,
  ): Promise<T>;
};
