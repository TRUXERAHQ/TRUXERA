import type { IntegrationConnector } from "./connector.ts";

/**
 * Provider-agnostic scheduled-sync eligibility.
 *
 * An integration is due when ALL of the following hold:
 * - status is CONNECTED or DEGRADED (DISCONNECTED/CONNECTING/ERROR/SYNCING
 *   are never scheduled — ERROR requires operator attention, SYNCING means
 *   a run is already in flight)
 * - a connector is registered and declares polling support
 * - the provider has a known expected sync interval
 * - enough time has elapsed since the last sync attempt
 * - no sync run is currently RUNNING for the integration
 *
 * This module is intentionally free of database access so the policy is
 * deterministic and unit-testable; callers supply the candidate rows.
 */
export type ScheduleCandidate = {
  integrationId: string;
  organizationId: string;
  providerKey: string;
  status: string;
  lastSyncAt: Date | string | null;
  hasRunningSync: boolean;
};

export type ScheduleDecision =
  | { due: true }
  | { due: false; reason: string };

const SCHEDULABLE_STATUSES = new Set(["CONNECTED", "DEGRADED"]);

export function isIntegrationDueForScheduledSync(input: {
  candidate: ScheduleCandidate;
  connector: IntegrationConnector | null;
  intervalMinutes: number | null;
  now?: Date;
}): ScheduleDecision {
  const { candidate, connector, intervalMinutes } = input;
  const now = input.now ?? new Date();

  if (candidate.hasRunningSync) {
    return { due: false, reason: "sync already running" };
  }
  if (!SCHEDULABLE_STATUSES.has(candidate.status)) {
    return { due: false, reason: `status ${candidate.status}` };
  }
  if (!connector) {
    return { due: false, reason: "no connector registered" };
  }
  if (!connector.descriptor.capabilities.polling) {
    return { due: false, reason: "connector does not support polling" };
  }
  if (
    typeof intervalMinutes !== "number" ||
    !Number.isFinite(intervalMinutes) ||
    intervalMinutes <= 0
  ) {
    return { due: false, reason: "no expected sync interval" };
  }

  if (!candidate.lastSyncAt) {
    // Never synced (e.g. initial sync failed at connect time) — due now.
    return { due: true };
  }

  const lastSyncAt =
    candidate.lastSyncAt instanceof Date
      ? candidate.lastSyncAt
      : new Date(candidate.lastSyncAt);
  if (Number.isNaN(lastSyncAt.getTime())) {
    return { due: true };
  }

  const elapsedMinutes = (now.getTime() - lastSyncAt.getTime()) / 60_000;
  if (elapsedMinutes < intervalMinutes) {
    return { due: false, reason: "interval not elapsed" };
  }

  return { due: true };
}
