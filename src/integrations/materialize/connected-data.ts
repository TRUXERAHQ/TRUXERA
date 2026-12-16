import { connectDatabase, db } from "../../prisma/db.ts";
import type {
  MaterializeRepository,
  OperationalDeliveryFields,
  OperationalDriverFields,
  OperationalLoadFields,
  OperationalTruckFields,
} from "./types.ts";

type Executor = Pick<typeof db, "orm">;

function toDateOrNull(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const LOAD_FIELDS = [
  "reference",
  "customerName",
  "pickupAddress",
  "pickupWindowStart",
  "pickupWindowEnd",
] as const;

const DELIVERY_FIELDS = [
  "destinationAddress",
  "deliveryWindowStart",
  "deliveryWindowEnd",
  "eta",
] as const;

const TRUCK_FIELDS = [
  "unitNumber",
  "vin",
  "make",
  "model",
  "year",
  "licensePlate",
  "vehicleType",
  "providerStatus",
] as const;

const DRIVER_FIELDS = ["name", "phone", "licenseNumber"] as const;

export function createConnectedDataRepository(
  executor?: Executor,
): MaterializeRepository {
  const orm = () => (executor ?? db).orm;

  return {
    async findExternalRecord({ organizationId, integrationId, providerKey, entityKind, externalId }) {
      await connectDatabase();
      return orm().public.ExternalRecord.where({
        organizationId,
        integrationId,
        providerKey,
        entityKind: entityKind as never,
        externalId,
      }).first();
    },

    async findLoadById({ organizationId, id }) {
      await connectDatabase();
      return orm().public.Load.where({ organizationId, id }).first();
    },

    async findLoadByReference({ organizationId, reference }) {
      await connectDatabase();
      return orm().public.Load.where({ organizationId, reference })
        .select("id")
        .first();
    },

    async createLoad({ organizationId, fields }) {
      await connectDatabase();
      if (!fields.customerName || !fields.pickupAddress) {
        throw new Error("External load is missing required fields.");
      }
      const row = await orm().public.Load.create({
        organizationId,
        reference: fields.reference,
        customerName: fields.customerName,
        pickupAddress: fields.pickupAddress,
        pickupWindowStart: toDateOrNull(fields.pickupWindowStart),
        pickupWindowEnd: toDateOrNull(fields.pickupWindowEnd),
        cargoDescription: null,
        weightKg: null,
      });
      return { id: row.id };
    },

    async updateLoadFields({ organizationId, id, fields }) {
      await connectDatabase();
      const update: Record<string, unknown> = {};
      for (const key of LOAD_FIELDS) {
        if (key in fields) {
          update[key] =
            key === "pickupWindowStart" || key === "pickupWindowEnd"
              ? toDateOrNull(fields[key])
              : fields[key];
        }
      }
      if (Object.keys(update).length === 0) return;
      await orm().public.Load.where({ organizationId, id }).update(update as never);
    },

    async findDeliveryById({ organizationId, id }) {
      await connectDatabase();
      return orm().public.Delivery.where({ organizationId, id }).first();
    },

    async createDelivery({ organizationId, loadId, stopNumber, fields }) {
      await connectDatabase();
      if (!fields.destinationAddress) {
        throw new Error("External delivery is missing required fields.");
      }
      const row = await orm().public.Delivery.create({
        organizationId,
        loadId,
        stopNumber,
        reference: null,
        recipientName: null,
        destinationAddress: fields.destinationAddress,
        deliveryWindowStart: toDateOrNull(fields.deliveryWindowStart),
        deliveryWindowEnd: toDateOrNull(fields.deliveryWindowEnd),
        eta: toDateOrNull(fields.eta),
        status: "PLANNED",
        riskLevel: "LOW",
        deliveredAt: null,
      });
      await orm().public.DeliveryEvent.create({
        organizationId,
        deliveryId: row.id,
        actorUserId: null,
        type: "STATUS_CHANGED",
        fromStatus: null,
        toStatus: "PLANNED",
        note: "Delivery materialized from connected external record.",
        location: null,
      });
      return { id: row.id };
    },

    async updateDeliveryFields({ organizationId, id, fields }) {
      await connectDatabase();
      const update: Record<string, unknown> = {};
      for (const key of DELIVERY_FIELDS) {
        if (key in fields) {
          update[key] =
            key === "deliveryWindowStart" ||
            key === "deliveryWindowEnd" ||
            key === "eta"
              ? toDateOrNull(fields[key])
              : fields[key];
        }
      }
      if (Object.keys(update).length === 0) return;
      await orm().public.Delivery.where({ organizationId, id }).update(update as never);
    },

    async maxDeliveryStopNumber({ organizationId, loadId }) {
      await connectDatabase();
      const rows = await orm().public.Delivery.where({ organizationId, loadId })
        .select("stopNumber")
        .all();
      return rows.reduce((max, row) => Math.max(max, row.stopNumber), 0);
    },

    async findTruckById({ organizationId, id }) {
      await connectDatabase();
      return orm().public.Truck.where({ organizationId, id }).first();
    },

    async findTruckByUnitNumber({ organizationId, unitNumber }) {
      await connectDatabase();
      return orm().public.Truck.where({ organizationId, unitNumber })
        .select("id")
        .first();
    },

    async findTruckByVin({ organizationId, vin }) {
      await connectDatabase();
      const rows = await orm().public.Truck.where({ organizationId, vin })
        .select("id")
        .all();
      return rows[0] ?? null;
    },

    async createTruck({ organizationId, fields }) {
      await connectDatabase();
      if (!fields.unitNumber?.trim()) {
        throw new Error("External truck is missing a unit number.");
      }
      const row = await orm().public.Truck.create({
        organizationId,
        unitNumber: fields.unitNumber.trim(),
        vin: fields.vin?.trim() || null,
        make: fields.make?.trim() || null,
        model: fields.model?.trim() || null,
        year: fields.year ?? null,
        licensePlate: fields.licensePlate?.trim() || null,
        vehicleType: (fields.vehicleType as never) ?? null,
        providerStatus: fields.providerStatus?.trim() || null,
      });
      return { id: row.id };
    },

    async updateTruckFields({ organizationId, id, fields }) {
      await connectDatabase();
      const update: Record<string, unknown> = {};
      for (const key of TRUCK_FIELDS) {
        if (key in fields) update[key] = fields[key];
      }
      if (Object.keys(update).length === 0) return;
      await orm().public.Truck.where({ organizationId, id }).update(update as never);
    },

    async findDriverById({ organizationId, id }) {
      await connectDatabase();
      return orm().public.Driver.where({ organizationId, id }).first();
    },

    async findDriverByLicenseNumber({ organizationId, licenseNumber }) {
      await connectDatabase();
      const rows = await orm().public.Driver.where({
        organizationId,
        licenseNumber,
      })
        .select("id")
        .all();
      return rows[0] ?? null;
    },

    async createDriver({ organizationId, fields }) {
      await connectDatabase();
      if (!fields.name?.trim()) {
        throw new Error("External driver is missing a name.");
      }
      const row = await orm().public.Driver.create({
        organizationId,
        name: fields.name.trim(),
        phone: fields.phone?.trim() || null,
        licenseNumber: fields.licenseNumber?.trim() || null,
      });
      return { id: row.id };
    },

    async updateDriverFields({ organizationId, id, fields }) {
      await connectDatabase();
      const update: Record<string, unknown> = {};
      for (const key of DRIVER_FIELDS) {
        if (key in fields) update[key] = fields[key];
      }
      if (Object.keys(update).length === 0) return;
      await orm().public.Driver.where({ organizationId, id }).update(update as never);
    },

    async upsertProviderVehicleAssignment({
      organizationId,
      integrationId,
      providerKey,
      truckId,
      driverId,
      externalVehicleId,
      externalDriverId,
      observedAt,
    }) {
      await connectDatabase();
      const observed = toDateOrNull(observedAt) ?? new Date();
      const existing = await orm().public.ProviderVehicleAssignment.where({
        organizationId,
        integrationId,
        truckId,
      }).first();
      if (existing) {
        await orm().public.ProviderVehicleAssignment.where({
          organizationId,
          id: existing.id,
        }).update({
          providerKey,
          driverId,
          externalVehicleId,
          externalDriverId,
          observedAt: observed,
        });
        return;
      }
      await orm().public.ProviderVehicleAssignment.create({
        organizationId,
        integrationId,
        providerKey,
        truckId,
        driverId,
        externalVehicleId,
        externalDriverId,
        observedAt: observed,
      });
    },

    async clearProviderVehicleAssignment({
      organizationId,
      integrationId,
      truckId,
    }) {
      await connectDatabase();
      await orm().public.ProviderVehicleAssignment.where({
        organizationId,
        integrationId,
        truckId,
      }).delete();
    },

    async linkExternalRecord({ organizationId, recordId, internalKind, internalId }) {
      await connectDatabase();
      await orm().public.ExternalRecord.where({
        organizationId,
        id: recordId,
      }).update({ internalKind, internalId });
    },

    async recordEvent({ organizationId, integrationId, kind, message, metadata }) {
      await connectDatabase();
      await orm().public.IntegrationEvent.create({
        organizationId,
        integrationId,
        actorUserId: null,
        kind: kind as never,
        message,
        metadata: JSON.stringify(metadata),
      });
    },

    async transaction<T>(fn: (repo: MaterializeRepository) => Promise<T>) {
      await connectDatabase();
      return db.transaction(async (tx) => fn(createConnectedDataRepository(tx)));
    },
  };
}

export type {
  OperationalLoadFields,
  OperationalDeliveryFields,
  OperationalTruckFields,
  OperationalDriverFields,
};
