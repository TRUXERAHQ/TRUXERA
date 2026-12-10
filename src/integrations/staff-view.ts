/**
 * Staff-facing integration detail shaping.
 *
 * Pure helpers that decide which integration fields are safe to show on
 * internal admin surfaces. The whitelist approach is deliberate: Integration
 * rows carry opaque config JSON that can contain secrets-adjacent values
 * (e.g. OAuth state hashes), so only explicitly known non-secret keys are
 * ever surfaced — everything else is dropped.
 */

/** Config keys verified as non-secret across all connectors. */
export const STAFF_SAFE_CONFIG_KEYS = [
  "statsTypes",
  "includeHos",
  "baseUrl",
  "locationsVersion",
  "tenantId",
  "environment",
] as const;

const SAFE_KEY_SET = new Set<string>(STAFF_SAFE_CONFIG_KEYS);

export type StaffSafeConfig = Record<string, string | number | boolean>;

/**
 * Extracts only whitelisted scalar config values. Accepts the raw
 * Integration.config column (JSON string) or an already-parsed value.
 * Nested objects/arrays and unknown keys are never propagated.
 */
export function pickSafeIntegrationConfig(
  rawConfig: unknown,
): StaffSafeConfig {
  let parsed: unknown = rawConfig;
  if (typeof rawConfig === "string") {
    if (!rawConfig.trim()) return {};
    try {
      parsed = JSON.parse(rawConfig);
    } catch {
      return {};
    }
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  const result: StaffSafeConfig = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!SAFE_KEY_SET.has(key)) continue;
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      result[key] = value;
    }
  }
  return result;
}

export type StaffIntegrationListItem = {
  id: string;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  providerKey: string;
  displayName: string;
  type: string;
  status: string;
  health: string;
  authKind: string;
  createdAt: string;
  updatedAt: string;
  lastSyncAt: string | null;
  lastSuccessfulSyncAt: string | null;
  consecutiveFailures: number;
  expectedSyncIntervalMinutes: number | null;
};

export type StaffIntegrationListFilters = {
  organizationId?: string;
  providerKey?: string;
  status?: string;
  health?: string;
};

/**
 * Pure, case-insensitive filter for the staff integrations list. Empty or
 * missing filter values match everything. Unknown filter values simply match
 * nothing rather than erroring — the UI only offers values present in data.
 */
export function filterStaffIntegrations(
  items: readonly StaffIntegrationListItem[],
  filters: StaffIntegrationListFilters,
): StaffIntegrationListItem[] {
  const organizationId = filters.organizationId?.trim();
  const providerKey = filters.providerKey?.trim().toLowerCase();
  const status = filters.status?.trim().toUpperCase();
  const health = filters.health?.trim().toUpperCase();
  return items.filter((item) => {
    if (organizationId && item.organization.id !== organizationId) {
      return false;
    }
    if (providerKey && item.providerKey.toLowerCase() !== providerKey) {
      return false;
    }
    if (status && item.status.toUpperCase() !== status) return false;
    if (health && item.health.toUpperCase() !== health) return false;
    return true;
  });
}

export type StaffIntegrationSyncRun = {
  id: string;
  trigger: string;
  status: string;
  recordsSeen: number;
  recordsCreated: number;
  recordsUpdated: number;
  recordsFailed: number;
  errorCode: string | null;
  errorSummary: string | null;
  startedAt: string;
  finishedAt: string | null;
};

export type StaffIntegrationEvent = {
  id: string;
  kind: string;
  message: string | null;
  metadata: unknown;
  createdAt: string;
};

export type StaffIntegrationDetail = {
  integration: {
    id: string;
    providerKey: string;
    displayName: string;
    type: string;
    status: string;
    health: string;
    authKind: string;
    createdAt: string;
    updatedAt: string;
    lastSyncAt: string | null;
    lastSuccessfulSyncAt: string | null;
    lastSyncError: string | null;
    consecutiveFailures: number;
    recordsProcessed: number;
    recordsFailed: number;
    linkedRecords: number;
    expectedSyncIntervalMinutes: number | null;
  };
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  credential: {
    hint: string | null;
    expiresAt: string | null;
    revokedAt: string | null;
  } | null;
  config: StaffSafeConfig;
  syncRuns: StaffIntegrationSyncRun[];
  events: StaffIntegrationEvent[];
};
