import { connectDatabase, db } from "./db";
import { getMembershipForUserInOrganization } from "./organization-data";
import { canReadIntegrations } from "@/src/integrations/policy";
import { isUuid } from "@/src/trucks/truck-policy";
import {
  getSignalPolicy,
  resolveSignalView,
} from "@/src/integrations/signals/policy";
import type {
  SignalProvenance,
  SignalSubjectKind,
  StoredSignal,
} from "@/src/integrations/signals/types";
import {
  STATIONARY_SPEED_MAX_MPS,
  vehicleLocationSpeedMps,
  type VehicleMotionRead,
  type VehicleMotionSample,
} from "@/src/fleet/vehicle-motion";

const LOCATION_SIGNAL_KIND = "VEHICLE_LOCATION";
const LOCATION_HISTORY_LIMIT = 160;

/**
 * Authorized batch read of resolved VEHICLE_LOCATION signals for a set of
 * trucks in one organization.
 *
 * Reuses the same resolution machinery as resolveSignalsForSubject —
 * OperationalSignalLatest projection, org-verified backing rows, and the
 * registered VEHICLE_LOCATION freshness/precedence policy — but resolves
 * many trucks in two queries instead of one resolution per truck.
 *
 * Location history is only fetched for trucks whose latest resolved
 * location already reports a stationary speed; moving trucks never pay
 * for the history read. Returns null when the caller lacks membership or
 * integration-read permission; trucks without any signal data are simply
 * absent from the map.
 */
export async function getVehicleMotionForOrganization(
  userId: string,
  organizationId: string,
  truckIds: string[],
  now: Date = new Date(),
): Promise<Record<string, VehicleMotionRead> | null> {
  if (!isUuid(organizationId)) return null;
  const membership = await getMembershipForUserInOrganization(
    userId,
    organizationId,
  );
  if (!membership || !canReadIntegrations(membership.role)) return null;

  const requested = new Set(
    truckIds.filter((id): id is string => typeof id === "string" && isUuid(id)),
  );
  if (requested.size === 0) return {};

  await connectDatabase();

  const latestRows = (
    await db.orm.public.OperationalSignalLatest.where({
      organizationId,
      subjectKind: "TRUCK" as SignalSubjectKind,
      signalKind: LOCATION_SIGNAL_KIND,
    }).all()
  ).filter((row) => requested.has(row.subjectId));

  if (latestRows.length === 0) return {};

  const backingCandidates = await db.orm.public.OperationalSignal.where(
    (s) => s.id.in(latestRows.map((row) => row.signalId)),
  ).all();
  const backingById = new Map(
    backingCandidates
      .filter((signal) => signal.organizationId === organizationId)
      .map((signal) => [signal.id, signal]),
  );

  const signalsByTruck = new Map<string, StoredSignal[]>();
  for (const row of latestRows) {
    const backing = backingById.get(row.signalId);
    if (!backing) continue;
    const stored: StoredSignal = {
      id: backing.id,
      organizationId: backing.organizationId,
      integrationId: backing.integrationId,
      providerKey: backing.providerKey,
      subjectKind: backing.subjectKind as SignalSubjectKind,
      subjectId: backing.subjectId,
      signalKind: backing.signalKind,
      value: backing.value,
      provenance: backing.provenance as SignalProvenance,
      sourceTimestamp: backing.sourceTimestamp,
      ingestedAt: backing.ingestedAt,
      sequence: backing.sequence,
      eventId: backing.eventId,
      dedupeKey: backing.dedupeKey,
      clockSkew: backing.clockSkew,
    };
    const list = signalsByTruck.get(row.subjectId) ?? [];
    list.push(stored);
    signalsByTruck.set(row.subjectId, list);
  }

  const policy = getSignalPolicy(LOCATION_SIGNAL_KIND);
  const result: Record<string, VehicleMotionRead> = {};
  const stationaryTruckIds = new Map<string, string>();

  for (const [truckId, signals] of signalsByTruck) {
    const { view } = resolveSignalView(signals, policy, now);
    if (!view) continue;

    const entry: VehicleMotionRead = {
      truckId,
      location: {
        value: view.value,
        sourceTimestamp: view.sourceTimestamp,
        stale: view.stale,
        conflict: view.conflict,
        providerKey: view.providerKey,
      },
      locationSamples: [],
    };
    result[truckId] = entry;

    if (!view.stale) {
      const speed = vehicleLocationSpeedMps(view.value);
      if (speed !== null && speed <= STATIONARY_SPEED_MAX_MPS) {
        stationaryTruckIds.set(truckId, view.providerKey);
      }
    }
  }

  for (const [truckId, providerKey] of stationaryTruckIds) {
    const rows = await db.orm.public.OperationalSignal.where({
      organizationId,
      subjectKind: "TRUCK" as SignalSubjectKind,
      subjectId: truckId,
      signalKind: LOCATION_SIGNAL_KIND,
      providerKey,
    })
      .orderBy((signal) => signal.sourceTimestamp.desc())
      .limit(LOCATION_HISTORY_LIMIT)
      .all();

    const samples: VehicleMotionSample[] = [];
    for (const row of rows) {
      if (row.clockSkew) continue;
      let value: unknown;
      try {
        value = JSON.parse(row.value);
      } catch {
        continue;
      }
      samples.push({
        value,
        sourceTimestamp: row.sourceTimestamp.toISOString(),
      });
    }
    result[truckId].locationSamples = samples;
  }

  return result;
}
