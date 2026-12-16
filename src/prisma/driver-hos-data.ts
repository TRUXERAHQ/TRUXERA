import { resolveSignalsForSubjectAuthorized } from "./operational-signals";
import {
  HOS_SIGNAL_KIND,
  normalizeDriverDutySignal,
  type DriverHosView,
} from "@/src/integrations/hos";

/**
 * Authorized read of a driver's latest HOS duty signal for one organization.
 *
 * Reuses resolveSignalsForSubjectAuthorized — membership + integration-read
 * permission + org-scoped subject verification + OperationalSignalLatest +
 * the registered DRIVER_DUTY_STATUS freshness policy (60 minutes). Returns
 * null when the caller is unauthorized or the driver does not exist in the
 * organization; returns an explicit "unavailable" view when no HOS signal
 * has ever been ingested.
 */
export async function getDriverHosForOrganization(
  userId: string,
  organizationId: string,
  driverId: string,
): Promise<DriverHosView | null> {
  const resolved = await resolveSignalsForSubjectAuthorized({
    userId,
    organizationId,
    subjectKind: "DRIVER",
    subjectId: driverId,
    signalKind: HOS_SIGNAL_KIND,
  });
  if (!resolved) return null;

  const signal = resolved.signals.find((s) => s.signalKind === HOS_SIGNAL_KIND);
  if (!signal) return { kind: "unavailable" };

  return normalizeDriverDutySignal({
    providerKey: signal.providerKey,
    value: signal.value,
    sourceTimestamp: signal.sourceTimestamp,
    stale: signal.stale,
    conflict: signal.conflict,
  });
}
