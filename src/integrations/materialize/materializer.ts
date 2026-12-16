import type { ExternalEntityKind } from "../types.ts";
import { resolveSharedField } from "./policy.ts";
import type {
  MaterializeRecordRef,
  MaterializeRepository,
  OperationalDeliveryFields,
  OperationalDriverFields,
  OperationalEntityMapper,
  OperationalLoadFields,
  OperationalTruckFields,
} from "./types.ts";

export type MaterializeOutcome = {
  mapped: number;
  updated: number;
  unchanged: number;
  failed: number;
};

const KIND_ORDER: Record<ExternalEntityKind, number> = {
  LOAD: 0,
  DELIVERY: 1,
  TRUCK: 2,
  DRIVER: 3,
  ASSIGNMENT: 4,
  CUSTOMER: 5,
};

function parsePayload(
  payload: string | null,
): Record<string, unknown> | null {
  if (!payload) return null;
  try {
    const parsed = JSON.parse(payload);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function dateField(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function comparableValue(
  raw: unknown,
  isDate: boolean,
): string | null {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw.toISOString();
  }
  if (typeof raw === "string") {
    return isDate ? dateField(raw) : raw;
  }
  if (typeof raw === "number") return String(raw);
  return null;
}

function loadComparable(
  record: Record<string, unknown> | null,
  field: keyof OperationalLoadFields,
): string | null {
  if (!record) return null;
  return comparableValue(
    record[field],
    field === "pickupWindowStart" || field === "pickupWindowEnd",
  );
}

function deliveryComparable(
  record: Record<string, unknown> | null,
  field: keyof OperationalDeliveryFields,
): string | null {
  if (!record) return null;
  return comparableValue(
    record[field],
    field === "deliveryWindowStart" ||
      field === "deliveryWindowEnd" ||
      field === "eta",
  );
}

const LOAD_SHARED_FIELDS = [
  "customerName",
  "pickupAddress",
  "pickupWindowStart",
  "pickupWindowEnd",
] as const;

const DELIVERY_SHARED_FIELDS = [
  "destinationAddress",
  "deliveryWindowStart",
  "deliveryWindowEnd",
  "eta",
] as const;

export async function materializeExternalRecords(input: {
  repository: MaterializeRepository;
  mapper: OperationalEntityMapper;
  organizationId: string;
  integrationId: string;
  providerKey: string;
  refs: MaterializeRecordRef[];
}): Promise<MaterializeOutcome> {
  const { repository, mapper } = input;
  const outcome: MaterializeOutcome = {
    mapped: 0,
    updated: 0,
    unchanged: 0,
    failed: 0,
  };

  const sorted = [...input.refs].sort(
    (a, b) =>
      KIND_ORDER[a.entityKind] - KIND_ORDER[b.entityKind] ||
      a.externalId.localeCompare(b.externalId),
  );

  for (const ref of sorted) {
    if (
      ref.entityKind !== "LOAD" &&
      ref.entityKind !== "DELIVERY" &&
      ref.entityKind !== "TRUCK" &&
      ref.entityKind !== "DRIVER"
    ) {
      continue;
    }
    try {
      const runRecord = <T>(
        fn: (repo: MaterializeRepository) => Promise<T>,
      ): Promise<T> =>
        repository.transaction
          ? repository.transaction(fn)
          : fn(repository);
      const result = await runRecord((repo) =>
        ref.entityKind === "LOAD"
          ? materializeLoad(repo, mapper, input, ref)
          : ref.entityKind === "DELIVERY"
            ? materializeDelivery(repo, mapper, input, ref)
            : ref.entityKind === "TRUCK"
              ? materializeTruck(repo, mapper, input, ref)
              : materializeDriver(repo, mapper, input, ref),
      );
      if (result === "mapped") outcome.mapped += 1;
      else if (result === "updated") outcome.updated += 1;
      else outcome.unchanged += 1;
    } catch (error) {
      outcome.failed += 1;
      await repository.recordEvent({
        organizationId: input.organizationId,
        integrationId: input.integrationId,
        kind: "EXTERNAL_RECORD_MAPPING_FAILED",
        message: `Failed to materialize ${ref.entityKind} "${ref.externalId}": ${
          error instanceof Error ? error.message.slice(0, 200) : "unknown error"
        }`,
        metadata: {
          providerKey: input.providerKey,
          entityKind: ref.entityKind,
          externalId: ref.externalId,
        },
      });
    }
  }

  // Provider driver↔vehicle assignments run as a post-pass: driver
  // external records are only linked to internal Drivers during this
  // same materialization run, so resolving them earlier would miss
  // first-sync links. TRUCK payloads carry an explicit `currentDriverId`
  // key (string = assigned, null = provider reports unassigned, absent =
  // provider does not report assignments and nothing changes).
  for (const ref of sorted) {
    if (ref.entityKind !== "TRUCK") continue;
    try {
      const runRecord = <T>(
        fn: (repo: MaterializeRepository) => Promise<T>,
      ): Promise<T> =>
        repository.transaction
          ? repository.transaction(fn)
          : fn(repository);
      await runRecord((repo) =>
        syncProviderVehicleAssignment(repo, input, ref),
      );
    } catch (error) {
      outcome.failed += 1;
      await repository.recordEvent({
        organizationId: input.organizationId,
        integrationId: input.integrationId,
        kind: "EXTERNAL_RECORD_MAPPING_FAILED",
        message: `Failed to sync provider vehicle assignment for truck "${ref.externalId}": ${
          error instanceof Error ? error.message.slice(0, 200) : "unknown error"
        }`,
        metadata: {
          providerKey: input.providerKey,
          entityKind: "TRUCK",
          externalId: ref.externalId,
        },
      });
    }
  }

  return outcome;
}

async function syncProviderVehicleAssignment(
  repository: MaterializeRepository,
  ctx: {
    organizationId: string;
    integrationId: string;
    providerKey: string;
  },
  ref: MaterializeRecordRef,
): Promise<void> {
  const record = await repository.findExternalRecord({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    providerKey: ctx.providerKey,
    entityKind: "TRUCK",
    externalId: ref.externalId,
  });
  const truckId = record?.internalId ?? null;
  if (!record || !truckId) return;

  const payload = parsePayload(record.payload);
  if (!payload || !("currentDriverId" in payload)) return;

  const currentDriverId = payload["currentDriverId"];
  if (currentDriverId === null) {
    await repository.clearProviderVehicleAssignment({
      organizationId: ctx.organizationId,
      integrationId: ctx.integrationId,
      truckId,
    });
    await repository.recordEvent({
      organizationId: ctx.organizationId,
      integrationId: ctx.integrationId,
      kind: "EXTERNAL_RECORD_MAPPED",
      message: `External truck "${ref.externalId}" reports no assigned driver; provider vehicle assignment cleared.`,
      metadata: {
        providerKey: ctx.providerKey,
        entityKind: "TRUCK",
        externalId: ref.externalId,
        internalId: truckId,
      },
    });
    return;
  }
  if (typeof currentDriverId !== "string" || !currentDriverId) return;

  const driverRecord = await repository.findExternalRecord({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    providerKey: ctx.providerKey,
    entityKind: "DRIVER",
    externalId: currentDriverId,
  });
  const driverId = driverRecord?.internalId ?? null;
  if (!driverId) {
    // The provider driver is not linked to an internal Driver yet (e.g.
    // first sync ordering). The assignment resolves on a later sync —
    // nothing is fabricated.
    return;
  }

  const syncedAt = record.lastSyncedAt;
  const observedAt =
    syncedAt instanceof Date
      ? syncedAt.toISOString()
      : typeof syncedAt === "string" && !Number.isNaN(Date.parse(syncedAt))
        ? new Date(syncedAt).toISOString()
        : new Date().toISOString();
  await repository.upsertProviderVehicleAssignment({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    providerKey: ctx.providerKey,
    truckId,
    driverId,
    externalVehicleId: ref.externalId,
    externalDriverId: currentDriverId,
    observedAt,
  });
  await repository.recordEvent({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    kind: "EXTERNAL_RECORD_MAPPED",
    message: `External truck "${ref.externalId}" provider assignment synced to driver "${currentDriverId}".`,
    metadata: {
      providerKey: ctx.providerKey,
      entityKind: "TRUCK",
      externalId: ref.externalId,
      internalId: truckId,
      driverInternalId: driverId,
      externalDriverId: currentDriverId,
    },
  });
}

async function materializeLoad(
  repository: MaterializeRepository,
  mapper: OperationalEntityMapper,
  ctx: {
    organizationId: string;
    integrationId: string;
    providerKey: string;
  },
  ref: MaterializeRecordRef,
): Promise<"mapped" | "updated" | "unchanged"> {
  const record = await repository.findExternalRecord({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    providerKey: ctx.providerKey,
    entityKind: "LOAD",
    externalId: ref.externalId,
  });
  if (!record) throw new Error("External record not found.");

  const payload = parsePayload(record.payload);
  if (!payload) throw new Error("External record payload is missing or invalid.");
  if (!mapper.mapLoad) {
    throw new Error("Provider mapper does not support LOAD records.");
  }

  const fields = mapper.mapLoad(payload);
  if (!fields) {
    throw new Error("External load is missing required operational fields.");
  }

  const previousPayload = parsePayload(ref.previousPayload);
  const previousFields = previousPayload ? mapper.mapLoad(previousPayload) : null;

  if (record.internalId) {
    const existing = await repository.findLoadById({
      organizationId: ctx.organizationId,
      id: record.internalId,
    });
    if (!existing) {
      throw new Error("Linked load no longer exists.");
    }

    const updates: Partial<OperationalLoadFields> = {};
    const conflicts: string[] = [];
    for (const field of LOAD_SHARED_FIELDS) {
      const decision = resolveSharedField({
        dbValue: loadComparable(existing, field),
        previousExternalValue: previousFields?.[field] ?? null,
        newExternalValue: fields[field] ?? null,
      });
      if (decision.action === "write") {
        (updates as Record<string, unknown>)[field] = decision.value;
      } else if (decision.action === "keep-manual") {
        conflicts.push(field);
      }
    }

    if (Object.keys(updates).length === 0) {
      if (conflicts.length > 0) {
        await repository.recordEvent({
          organizationId: ctx.organizationId,
          integrationId: ctx.integrationId,
          kind: "EXTERNAL_RECORD_MAPPED",
          message: `External load "${ref.externalId}" unchanged; ${conflicts.length} field(s) preserved as manual edits.`,
          metadata: {
            providerKey: ctx.providerKey,
            entityKind: "LOAD",
            externalId: ref.externalId,
            internalId: record.internalId,
            preservedFields: conflicts,
          },
        });
      }
      return conflicts.length > 0 ? "updated" : "unchanged";
    }

    await repository.updateLoadFields({
      organizationId: ctx.organizationId,
      id: record.internalId,
      fields: updates,
    });
    await repository.recordEvent({
      organizationId: ctx.organizationId,
      integrationId: ctx.integrationId,
      kind: "EXTERNAL_RECORD_MAPPED",
      message: `External load "${ref.externalId}" updated ${Object.keys(updates).length} field(s).`,
      metadata: {
        providerKey: ctx.providerKey,
        entityKind: "LOAD",
        externalId: ref.externalId,
        internalId: record.internalId,
        updatedFields: Object.keys(updates),
        preservedFields: conflicts,
      },
    });
    return "updated";
  }

  const collision = await repository.findLoadByReference({
    organizationId: ctx.organizationId,
    reference: fields.reference,
  });
  if (collision) {
    throw new Error(
      `Load reference "${fields.reference}" already exists and is not linked to this external record.`,
    );
  }

  const created = await repository.createLoad({
    organizationId: ctx.organizationId,
    fields,
  });
  await repository.linkExternalRecord({
    organizationId: ctx.organizationId,
    recordId: record.id,
    internalKind: "Load",
    internalId: created.id,
  });
  await repository.recordEvent({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    kind: "EXTERNAL_RECORD_MAPPED",
    message: `External load "${ref.externalId}" materialized as load ${fields.reference}.`,
    metadata: {
      providerKey: ctx.providerKey,
      entityKind: "LOAD",
      externalId: ref.externalId,
      internalId: created.id,
    },
  });
  return "mapped";
}

function truckComparable(
  record: Record<string, unknown> | null,
  field: keyof OperationalTruckFields,
): string | null {
  if (!record) return null;
  return comparableValue(record[field] as string | null, false);
}

function driverComparable(
  record: Record<string, unknown> | null,
  field: keyof OperationalDriverFields,
): string | null {
  if (!record) return null;
  return comparableValue(record[field] as string | null, false);
}

const TRUCK_SHARED_FIELDS = [
  "unitNumber",
  "vin",
  "make",
  "model",
  "year",
  "licensePlate",
  "vehicleType",
  "providerStatus",
] as const;
const DRIVER_SHARED_FIELDS = ["name", "phone", "licenseNumber"] as const;

async function materializeTruck(
  repository: MaterializeRepository,
  mapper: OperationalEntityMapper,
  ctx: {
    organizationId: string;
    integrationId: string;
    providerKey: string;
  },
  ref: MaterializeRecordRef,
): Promise<"mapped" | "updated" | "unchanged"> {
  if (!mapper.mapTruck) {
    throw new Error("Provider mapper does not support TRUCK records.");
  }
  const record = await repository.findExternalRecord({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    providerKey: ctx.providerKey,
    entityKind: "TRUCK",
    externalId: ref.externalId,
  });
  if (!record) throw new Error("External record not found.");

  const payload = parsePayload(record.payload);
  if (!payload) throw new Error("External record payload is missing or invalid.");

  const fields = mapper.mapTruck(payload);
  if (!fields) {
    throw new Error("External truck is missing required operational fields.");
  }

  if (record.internalId) {
    const existing = await repository.findTruckById({
      organizationId: ctx.organizationId,
      id: record.internalId,
    });
    if (!existing) {
      throw new Error("Linked truck no longer exists.");
    }

    const previousPayload = parsePayload(ref.previousPayload);
    const previousFields = previousPayload ? mapper.mapTruck(previousPayload) : null;

    const updates: Partial<OperationalTruckFields> = {};
    const conflicts: string[] = [];
    for (const field of TRUCK_SHARED_FIELDS) {
      const decision = resolveSharedField({
        dbValue: truckComparable(existing, field),
        previousExternalValue:
          previousFields?.[field] != null
            ? comparableValue(previousFields[field], false)
            : null,
        newExternalValue: comparableValue(fields[field], false),
      });
      if (decision.action === "write") {
        (updates as Record<string, unknown>)[field] = decision.value;
      } else if (decision.action === "keep-manual") {
        conflicts.push(field);
      }
    }

    if (Object.keys(updates).length === 0) {
      if (conflicts.length > 0) {
        await repository.recordEvent({
          organizationId: ctx.organizationId,
          integrationId: ctx.integrationId,
          kind: "EXTERNAL_RECORD_MAPPED",
          message: `External truck "${ref.externalId}" unchanged; ${conflicts.length} field(s) preserved as manual edits.`,
          metadata: {
            providerKey: ctx.providerKey,
            entityKind: "TRUCK",
            externalId: ref.externalId,
            internalId: record.internalId,
            preservedFields: conflicts,
          },
        });
      }
      return conflicts.length > 0 ? "updated" : "unchanged";
    }

    await repository.updateTruckFields({
      organizationId: ctx.organizationId,
      id: record.internalId,
      fields: updates,
    });
    await repository.recordEvent({
      organizationId: ctx.organizationId,
      integrationId: ctx.integrationId,
      kind: "EXTERNAL_RECORD_MAPPED",
      message: `External truck "${ref.externalId}" updated ${Object.keys(updates).length} field(s).`,
      metadata: {
        providerKey: ctx.providerKey,
        entityKind: "TRUCK",
        externalId: ref.externalId,
        internalId: record.internalId,
        updatedFields: Object.keys(updates),
        preservedFields: conflicts,
      },
    });
    return "updated";
  }

  // Identity resolution mirrors linkFleetEntities: unit number first,
  // then VIN. A match links/updates instead of creating a duplicate.
  const unitNumber = fields.unitNumber?.trim() || null;
  const vin = fields.vin?.trim() || null;
  const matched =
    (unitNumber
      ? await repository.findTruckByUnitNumber({
          organizationId: ctx.organizationId,
          unitNumber,
        })
      : null) ??
    (vin
      ? await repository.findTruckByVin({
          organizationId: ctx.organizationId,
          vin,
        })
      : null);

  if (matched) {
    const existing = await repository.findTruckById({
      organizationId: ctx.organizationId,
      id: matched.id,
    });
    const updates: Partial<OperationalTruckFields> = {};
    if (existing) {
      for (const field of TRUCK_SHARED_FIELDS) {
        const next = comparableValue(fields[field], false);
        const db = truckComparable(existing, field);
        if (next !== null && db !== next) {
          const decision = resolveSharedField({
            dbValue: db,
            previousExternalValue: null,
            newExternalValue: next,
          });
          if (decision.action === "write") {
            (updates as Record<string, unknown>)[field] = decision.value;
          }
        }
      }
    }
    if (Object.keys(updates).length > 0) {
      await repository.updateTruckFields({
        organizationId: ctx.organizationId,
        id: matched.id,
        fields: updates,
      });
    }
    await repository.linkExternalRecord({
      organizationId: ctx.organizationId,
      recordId: record.id,
      internalKind: "Truck",
      internalId: matched.id,
    });
    await repository.recordEvent({
      organizationId: ctx.organizationId,
      integrationId: ctx.integrationId,
      kind: "EXTERNAL_RECORD_MAPPED",
      message: `External truck "${ref.externalId}" linked to existing truck ${matched.id}.`,
      metadata: {
        providerKey: ctx.providerKey,
        entityKind: "TRUCK",
        externalId: ref.externalId,
        internalId: matched.id,
      },
    });
    return Object.keys(updates).length > 0 ? "updated" : "unchanged";
  }

  if (!unitNumber) {
    throw new Error(
      "External truck has no unit number and cannot be created.",
    );
  }

  const created = await repository.createTruck({
    organizationId: ctx.organizationId,
    fields,
  });
  await repository.linkExternalRecord({
    organizationId: ctx.organizationId,
    recordId: record.id,
    internalKind: "Truck",
    internalId: created.id,
  });
  await repository.recordEvent({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    kind: "EXTERNAL_RECORD_MAPPED",
    message: `External truck "${ref.externalId}" materialized as truck ${unitNumber}.`,
    metadata: {
      providerKey: ctx.providerKey,
      entityKind: "TRUCK",
      externalId: ref.externalId,
      internalId: created.id,
    },
  });
  return "mapped";
}

async function materializeDriver(
  repository: MaterializeRepository,
  mapper: OperationalEntityMapper,
  ctx: {
    organizationId: string;
    integrationId: string;
    providerKey: string;
  },
  ref: MaterializeRecordRef,
): Promise<"mapped" | "updated" | "unchanged"> {
  if (!mapper.mapDriver) {
    throw new Error("Provider mapper does not support DRIVER records.");
  }
  const record = await repository.findExternalRecord({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    providerKey: ctx.providerKey,
    entityKind: "DRIVER",
    externalId: ref.externalId,
  });
  if (!record) throw new Error("External record not found.");

  const payload = parsePayload(record.payload);
  if (!payload) throw new Error("External record payload is missing or invalid.");

  const fields = mapper.mapDriver(payload);
  if (!fields) {
    throw new Error("External driver is missing required operational fields.");
  }

  if (record.internalId) {
    const existing = await repository.findDriverById({
      organizationId: ctx.organizationId,
      id: record.internalId,
    });
    if (!existing) {
      throw new Error("Linked driver no longer exists.");
    }

    const previousPayload = parsePayload(ref.previousPayload);
    const previousFields = previousPayload ? mapper.mapDriver(previousPayload) : null;

    const updates: Partial<OperationalDriverFields> = {};
    const conflicts: string[] = [];
    for (const field of DRIVER_SHARED_FIELDS) {
      const decision = resolveSharedField({
        dbValue: driverComparable(existing, field),
        previousExternalValue:
          previousFields?.[field] != null
            ? comparableValue(previousFields[field], false)
            : null,
        newExternalValue: comparableValue(fields[field], false),
      });
      if (decision.action === "write") {
        (updates as Record<string, unknown>)[field] = decision.value;
      } else if (decision.action === "keep-manual") {
        conflicts.push(field);
      }
    }

    if (Object.keys(updates).length === 0) {
      if (conflicts.length > 0) {
        await repository.recordEvent({
          organizationId: ctx.organizationId,
          integrationId: ctx.integrationId,
          kind: "EXTERNAL_RECORD_MAPPED",
          message: `External driver "${ref.externalId}" unchanged; ${conflicts.length} field(s) preserved as manual edits.`,
          metadata: {
            providerKey: ctx.providerKey,
            entityKind: "DRIVER",
            externalId: ref.externalId,
            internalId: record.internalId,
            preservedFields: conflicts,
          },
        });
      }
      return conflicts.length > 0 ? "updated" : "unchanged";
    }

    await repository.updateDriverFields({
      organizationId: ctx.organizationId,
      id: record.internalId,
      fields: updates,
    });
    await repository.recordEvent({
      organizationId: ctx.organizationId,
      integrationId: ctx.integrationId,
      kind: "EXTERNAL_RECORD_MAPPED",
      message: `External driver "${ref.externalId}" updated ${Object.keys(updates).length} field(s).`,
      metadata: {
        providerKey: ctx.providerKey,
        entityKind: "DRIVER",
        externalId: ref.externalId,
        internalId: record.internalId,
        updatedFields: Object.keys(updates),
        preservedFields: conflicts,
      },
    });
    return "updated";
  }

  // Identity resolution mirrors linkFleetEntities: license number only.
  // Drivers without a license number cannot be matched, but once created
  // they are tracked through the ExternalRecord internal link, so repeat
  // syncs remain idempotent.
  const licenseNumber = fields.licenseNumber?.trim() || null;
  const matched = licenseNumber
    ? await repository.findDriverByLicenseNumber({
        organizationId: ctx.organizationId,
        licenseNumber,
      })
    : null;

  if (matched) {
    const existing = await repository.findDriverById({
      organizationId: ctx.organizationId,
      id: matched.id,
    });
    const updates: Partial<OperationalDriverFields> = {};
    if (existing) {
      for (const field of DRIVER_SHARED_FIELDS) {
        const next = comparableValue(fields[field], false);
        const db = driverComparable(existing, field);
        if (next !== null && db !== next) {
          const decision = resolveSharedField({
            dbValue: db,
            previousExternalValue: null,
            newExternalValue: next,
          });
          if (decision.action === "write") {
            (updates as Record<string, unknown>)[field] = decision.value;
          }
        }
      }
    }
    if (Object.keys(updates).length > 0) {
      await repository.updateDriverFields({
        organizationId: ctx.organizationId,
        id: matched.id,
        fields: updates,
      });
    }
    await repository.linkExternalRecord({
      organizationId: ctx.organizationId,
      recordId: record.id,
      internalKind: "Driver",
      internalId: matched.id,
    });
    await repository.recordEvent({
      organizationId: ctx.organizationId,
      integrationId: ctx.integrationId,
      kind: "EXTERNAL_RECORD_MAPPED",
      message: `External driver "${ref.externalId}" linked to existing driver ${matched.id}.`,
      metadata: {
        providerKey: ctx.providerKey,
        entityKind: "DRIVER",
        externalId: ref.externalId,
        internalId: matched.id,
      },
    });
    return Object.keys(updates).length > 0 ? "updated" : "unchanged";
  }

  if (!fields.name?.trim()) {
    throw new Error(
      "External driver has no name and cannot be created.",
    );
  }

  const created = await repository.createDriver({
    organizationId: ctx.organizationId,
    fields,
  });
  await repository.linkExternalRecord({
    organizationId: ctx.organizationId,
    recordId: record.id,
    internalKind: "Driver",
    internalId: created.id,
  });
  await repository.recordEvent({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    kind: "EXTERNAL_RECORD_MAPPED",
    message: `External driver "${ref.externalId}" materialized as driver ${fields.name}.`,
    metadata: {
      providerKey: ctx.providerKey,
      entityKind: "DRIVER",
      externalId: ref.externalId,
      internalId: created.id,
    },
  });
  return "mapped";
}

async function materializeDelivery(
  repository: MaterializeRepository,
  mapper: OperationalEntityMapper,
  ctx: {
    organizationId: string;
    integrationId: string;
    providerKey: string;
  },
  ref: MaterializeRecordRef,
): Promise<"mapped" | "updated" | "unchanged"> {
  const record = await repository.findExternalRecord({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    providerKey: ctx.providerKey,
    entityKind: "DELIVERY",
    externalId: ref.externalId,
  });
  if (!record) throw new Error("External record not found.");

  const payload = parsePayload(record.payload);
  if (!payload) throw new Error("External record payload is missing or invalid.");
  if (!mapper.mapDelivery) {
    throw new Error("Provider mapper does not support DELIVERY records.");
  }

  const fields = mapper.mapDelivery(payload);
  if (!fields) {
    throw new Error("External delivery is missing required operational fields.");
  }

  // Resolve parent load through the sibling LOAD ExternalRecord link.
  const loadRecord = await repository.findExternalRecord({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    providerKey: ctx.providerKey,
    entityKind: "LOAD",
    externalId: fields.orderExternalId,
  });
  if (!loadRecord?.internalId) {
    throw new Error(
      `Parent external load "${fields.orderExternalId}" is not materialized yet.`,
    );
  }
  const load = await repository.findLoadById({
    organizationId: ctx.organizationId,
    id: loadRecord.internalId,
  });
  if (!load) throw new Error("Linked parent load no longer exists.");

  if (record.internalId) {
    const existing = await repository.findDeliveryById({
      organizationId: ctx.organizationId,
      id: record.internalId,
    });
    if (!existing) {
      throw new Error("Linked delivery no longer exists.");
    }

    const previousPayload = parsePayload(ref.previousPayload);
    const previousFields = previousPayload
      ? mapper.mapDelivery(previousPayload)
      : null;
    const updates: Partial<OperationalDeliveryFields> = {};
    const conflicts: string[] = [];
    for (const field of DELIVERY_SHARED_FIELDS) {
      const decision = resolveSharedField({
        dbValue: deliveryComparable(existing, field),
        previousExternalValue:
          (previousFields as Record<string, unknown> | null)?.[field] as
            | string
            | null
            | undefined ?? null,
        newExternalValue: (fields as Record<string, unknown>)[field] as
          | string
          | null,
      });
      if (decision.action === "write") {
        (updates as Record<string, unknown>)[field] = decision.value;
      } else if (decision.action === "keep-manual") {
        conflicts.push(field);
      }
    }

    if (Object.keys(updates).length === 0) {
      if (conflicts.length > 0) {
        await repository.recordEvent({
          organizationId: ctx.organizationId,
          integrationId: ctx.integrationId,
          kind: "EXTERNAL_RECORD_MAPPED",
          message: `External delivery "${ref.externalId}" unchanged; ${conflicts.length} field(s) preserved as manual edits.`,
          metadata: {
            providerKey: ctx.providerKey,
            entityKind: "DELIVERY",
            externalId: ref.externalId,
            internalId: record.internalId,
            preservedFields: conflicts,
          },
        });
      }
      return conflicts.length > 0 ? "updated" : "unchanged";
    }

    await repository.updateDeliveryFields({
      organizationId: ctx.organizationId,
      id: record.internalId,
      fields: updates,
    });
    await repository.recordEvent({
      organizationId: ctx.organizationId,
      integrationId: ctx.integrationId,
      kind: "EXTERNAL_RECORD_MAPPED",
      message: `External delivery "${ref.externalId}" updated ${Object.keys(updates).length} field(s).`,
      metadata: {
        providerKey: ctx.providerKey,
        entityKind: "DELIVERY",
        externalId: ref.externalId,
        internalId: record.internalId,
        updatedFields: Object.keys(updates),
        preservedFields: conflicts,
      },
    });
    return "updated";
  }

  const maxStop = await repository.maxDeliveryStopNumber({
    organizationId: ctx.organizationId,
    loadId: loadRecord.internalId,
  });
  const created = await repository.createDelivery({
    organizationId: ctx.organizationId,
    loadId: loadRecord.internalId,
    stopNumber: maxStop + 1,
    fields,
  });
  await repository.linkExternalRecord({
    organizationId: ctx.organizationId,
    recordId: record.id,
    internalKind: "Delivery",
    internalId: created.id,
  });
  await repository.recordEvent({
    organizationId: ctx.organizationId,
    integrationId: ctx.integrationId,
    kind: "EXTERNAL_RECORD_MAPPED",
    message: `External delivery "${ref.externalId}" materialized under load ${loadRecord.internalId}.`,
    metadata: {
      providerKey: ctx.providerKey,
      entityKind: "DELIVERY",
      externalId: ref.externalId,
      internalId: created.id,
      loadInternalId: loadRecord.internalId,
    },
  });
  return "mapped";
}
