import { createHash, randomBytes } from "node:crypto";
import { connectDatabase, db } from "./db";
import { getMembershipForUserInOrganization } from "./organization-data";
import { isUuid } from "@/src/trucks/truck-policy";
import { isAccountWritable } from "@/src/account/account-status";
import {
  canAdministerIntegrations,
  canReadIntegrations,
} from "@/src/integrations/policy";
import {
  IntegrationCredentialVault,
  createAesGcmCredentialCipher,
} from "@/src/integrations/vault";
import {
  parseIntegrationCredentialInput,
  type IntegrationCredentialPayload,
} from "@/src/integrations/auth";
import { getConnector, listConnectors } from "@/src/integrations/registry";
import { registerBuiltinConnectors } from "@/src/integrations/connectors";
import { runIntegrationSync, type SyncBackend } from "@/src/integrations/sync";
import {
  getOperationalMapper,
  getProviderSyncIntervalMinutes,
  registerOperationalMapper,
  registerProviderSyncInterval,
} from "@/src/integrations/materialize/registry";
import { mcleodOperationalMapper } from "@/src/integrations/materialize/mcleod";
import {
  samsaraFleetMapper,
  motiveFleetMapper,
} from "@/src/integrations/materialize/fleet";
import { materializeExternalRecords } from "@/src/integrations/materialize/materializer";
import {
  isIntegrationDueForScheduledSync,
  type ScheduleCandidate,
} from "@/src/integrations/scheduler";
import {
  DEFAULT_SYNC_RETRY_POLICY,
  type RetryPolicy,
} from "@/src/integrations/retry";
import {
  ingestConnectorSignals,
  ingestOperationalSignals,
  linkFleetEntities,
} from "./operational-signals";
import {
  SAMSARA_EXPECTED_SYNC_INTERVAL_MINUTES,
  SAMSARA_PROVIDER_KEY,
} from "@/src/integrations/connectors/samsara";
import { samsaraFleetEntityExtractor } from "@/src/integrations/connectors/samsara-normalize";
import {
  MOTIVE_EXPECTED_SYNC_INTERVAL_MINUTES,
  MOTIVE_PROVIDER_KEY,
} from "@/src/integrations/connectors/motive";
import { motiveFleetEntityExtractor } from "@/src/integrations/connectors/motive-normalize";
import { registerFleetEntityExtractor } from "@/src/integrations/signals/entity-link";
import { registerSignalPolicy } from "@/src/integrations/signals/policy";
import { createConnectedDataRepository } from "@/src/integrations/materialize/connected-data";
import { parseWebhookEnvelope, webhookPayloadHash } from "@/src/integrations/webhooks";
import {
  createOAuthState,
  isOAuthCredentialExpiring,
  verifyOAuthState,
} from "@/src/integrations/oauth";
import { assertIntegrationSlotAvailable } from "./billing-entitlements";
import { computeIntegrationHealth } from "@/src/integrations/lifecycle";
import {
  redactSecrets,
  toSafeIntegrationError,
} from "@/src/integrations/errors";
import { pickSafeIntegrationConfig } from "@/src/integrations/staff-view";
import { isTruxeraStaffUserId } from "@/src/auth/truxera-staff";
import type { ConnectorDescriptor } from "@/src/integrations/connector";
import type { SyncTrigger } from "@/src/integrations/types";

registerBuiltinConnectors();
registerOperationalMapper("mcleod-track-and-trace", mcleodOperationalMapper);
registerOperationalMapper(SAMSARA_PROVIDER_KEY, samsaraFleetMapper);
registerOperationalMapper(MOTIVE_PROVIDER_KEY, motiveFleetMapper);
registerProviderSyncInterval(
  SAMSARA_PROVIDER_KEY,
  SAMSARA_EXPECTED_SYNC_INTERVAL_MINUTES,
);
registerProviderSyncInterval(
  MOTIVE_PROVIDER_KEY,
  MOTIVE_EXPECTED_SYNC_INTERVAL_MINUTES,
);
registerFleetEntityExtractor(SAMSARA_PROVIDER_KEY, samsaraFleetEntityExtractor);
registerFleetEntityExtractor(MOTIVE_PROVIDER_KEY, motiveFleetEntityExtractor);
for (const kind of [
  "VEHICLE_LOCATION",
  "VEHICLE_MOTION_STATE",
  "DRIVER_DUTY_STATUS",
]) {
  registerSignalPolicy(kind, {
    precedence: [SAMSARA_PROVIDER_KEY, MOTIVE_PROVIDER_KEY],
    maxSourceAgeMinutes: 60,
    preferFreshness: true,
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type OperationResult<T> = { ok: true; value: T } | { ok: false; error: string };

const credentialVault = new IntegrationCredentialVault(
  {
    async saveCredential(input) {
      await connectDatabase();
      const existing = await db.orm.public.IntegrationCredential.where({
        integrationId: input.integrationId,
      }).first();
      if (existing) {
        await db.orm.public.IntegrationCredential.where({
          id: existing.id,
        }).update({
          authKind: input.authKind as never,
          ciphertext: input.ciphertext,
          keyVersion: input.keyVersion,
          hint: input.hint,
          expiresAt: input.expiresAt,
          revokedAt: null,
        });
        return;
      }
      await db.orm.public.IntegrationCredential.create({
        organizationId: input.organizationId,
        integrationId: input.integrationId,
        authKind: input.authKind as never,
        ciphertext: input.ciphertext,
        keyVersion: input.keyVersion,
        hint: input.hint,
        expiresAt: input.expiresAt,
      });
    },
    async getCredential({ organizationId, integrationId }) {
      await connectDatabase();
      return db.orm.public.IntegrationCredential.where({
        organizationId,
        integrationId,
      }).first();
    },
    async revokeCredential({ organizationId, integrationId }) {
      await connectDatabase();
      await db.orm.public.IntegrationCredential.where({
        organizationId,
        integrationId,
      }).update({ revokedAt: new Date() });
    },
  },
  createAesGcmCredentialCipher(),
);

function parseJsonColumn(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function serializeJsonColumn(value: Record<string, unknown> | null | undefined) {
  return value && Object.keys(value).length > 0 ? JSON.stringify(value) : null;
}

async function recordIntegrationEvent(
  executor: Pick<Tx, "orm"> | typeof db,
  input: {
    organizationId: string;
    integrationId?: string | null;
    actorUserId?: string | null;
    kind: string;
    message?: string | null;
    metadata?: Record<string, unknown> | null;
  },
) {
  await executor.orm.public.IntegrationEvent.create({
    organizationId: input.organizationId,
    integrationId: input.integrationId ?? null,
    actorUserId: input.actorUserId ?? null,
    kind: input.kind as never,
    message: input.message ?? null,
    metadata: serializeJsonColumn(input.metadata ?? null),
  });
}

export type IntegrationSummary = {
  id: string;
  providerKey: string;
  displayName: string;
  type: string;
  status: string;
  authKind: string;
  health: string;
  lastSyncAt: string | null;
  lastSuccessfulSyncAt: string | null;
  lastSyncError: string | null;
  recordsProcessed: number;
  recordsFailed: number;
  consecutiveFailures: number;
  linkedRecords: number;
  createdAt: string;
};

function toSummary(row: {
  id: string;
  providerKey: string;
  displayName: string;
  type: string;
  status: string;
  authKind: string;
  lastSyncAt: Date | null;
  lastSuccessfulSyncAt: Date | null;
  lastSyncError: string | null;
  recordsProcessed: number;
  recordsFailed: number;
  consecutiveFailures: number;
  createdAt: Date;
}, linkedRecords = 0): IntegrationSummary {
  return {
    id: row.id,
    providerKey: row.providerKey,
    displayName: row.displayName,
    type: row.type,
    status: row.status,
    authKind: row.authKind,
    health: computeIntegrationHealth({
      status: row.status as never,
      lastSuccessfulSyncAt: row.lastSuccessfulSyncAt,
      lastSyncError: row.lastSyncError,
      consecutiveFailures: row.consecutiveFailures,
    }),
    lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    lastSuccessfulSyncAt: row.lastSuccessfulSyncAt?.toISOString() ?? null,
    lastSyncError: row.lastSyncError,
    recordsProcessed: row.recordsProcessed,
    recordsFailed: row.recordsFailed,
    consecutiveFailures: row.consecutiveFailures,
    linkedRecords,
    createdAt: row.createdAt.toISOString(),
  };
}

async function countLinkedRecords(
  organizationId: string,
  integrationId: string,
): Promise<number> {
  await connectDatabase();
  const rows = await db.orm.public.ExternalRecord.where({
    organizationId,
    integrationId,
  })
    .select("internalId")
    .all();
  return rows.filter((row) => row.internalId !== null).length;
}

async function authorizeOrgRead(userId: string, organizationId: string) {
  if (!isUuid(organizationId)) return null;
  const membership = await getMembershipForUserInOrganization(
    userId,
    organizationId,
  );
  if (!membership || !canReadIntegrations(membership.role)) return null;
  return membership;
}

async function authorizeOrgAdmin(userId: string, organizationId: string) {
  if (!isUuid(organizationId)) return null;
  const membership = await getMembershipForUserInOrganization(
    userId,
    organizationId,
  );
  if (!membership || !canAdministerIntegrations(membership.role)) return null;
  const organization = await db.orm.public.Organization.where({
    id: organizationId,
  })
    .select("status")
    .first();
  if (!organization || !isAccountWritable(organization.status)) return null;
  return membership;
}

/**
 * TRUXERA staff may exceed the plan's active-integration count for staging
 * and provider testing. Resolved server-side from the staff email allowlist
 * and bound to the acting user id; applies ONLY to the integration-count
 * entitlement — org-admin membership, credential validation, and webhook
 * security are unaffected. Fails closed when no staff session exists.
 */
async function staffBypassesIntegrationLimit(
  userId: string,
): Promise<boolean> {
  return isTruxeraStaffUserId(userId);
}

export async function listIntegrationsForOrganization(
  userId: string,
  organizationId: string,
): Promise<IntegrationSummary[]> {
  const membership = await authorizeOrgRead(userId, organizationId);
  if (!membership) return [];
  await connectDatabase();
  const rows = await db.orm.public.Integration.where({ organizationId })
    .orderBy((integration) => integration.createdAt.asc())
    .all();
  return Promise.all(
    rows.map(async (row) =>
      toSummary(row, await countLinkedRecords(organizationId, row.id)),
    ),
  );
}

export async function getIntegrationForOrganization(
  userId: string,
  organizationId: string,
  integrationId: string,
) {
  const membership = await authorizeOrgRead(userId, organizationId);
  if (!membership || !isUuid(integrationId)) return null;
  await connectDatabase();
  const row = await db.orm.public.Integration.where({
    organizationId,
    id: integrationId,
  }).first();
  return row
    ? toSummary(row, await countLinkedRecords(organizationId, row.id))
    : null;
}

export async function listConnectorCatalog() {
  return listConnectors().map((connector) => ({
    ...connector.descriptor,
    oauthAvailable: connector.oauth?.isConfigured() ?? false,
  }));
}

export async function createIntegrationConnection(
  userId: string,
  organizationId: string,
  input: {
    providerKey: string;
    displayName?: string;
    config?: Record<string, unknown>;
    credential?: unknown;
  },
): Promise<OperationResult<IntegrationSummary>> {
  const membership = await authorizeOrgAdmin(userId, organizationId);
  if (!membership) {
    return {
      ok: false,
      error: "Only organization owners and admins can manage integrations.",
    };
  }

  const connector = getConnector(input.providerKey);
  if (!connector) {
    return {
      ok: false,
      error: `No connector is registered for provider "${input.providerKey}".`,
    };
  }
  const descriptor = connector.descriptor;

  let credential: IntegrationCredentialPayload | null = null;
  if (input.credential !== undefined && input.credential !== null) {
    const parsed = parseIntegrationCredentialInput(
      input.credential as Parameters<typeof parseIntegrationCredentialInput>[0],
    );
    if (!parsed.ok) return { ok: false, error: parsed.error };
    credential = parsed.credential;
    if (!descriptor.auth.kinds.includes(credential.kind)) {
      return {
        ok: false,
        error: `Provider "${descriptor.displayName}" does not support ${credential.kind} authentication.`,
      };
    }
  }
  if (descriptor.auth.requiresCredential && !credential) {
    return {
      ok: false,
      error: "This provider requires credentials before connecting.",
    };
  }

  await connectDatabase();

  const staffBypass = await staffBypassesIntegrationLimit(userId);

  const created = await db.transaction(async (tx) => {
    const organization = await tx.orm.public.Organization.where({
      id: organizationId,
    })
      .forNoKeyUpdate()
      .first();
    if (!organization) {
      return { ok: false as const, error: "The selected organization was not found." };
    }

    const integrationGate = await assertIntegrationSlotAvailable(
      tx,
      organizationId,
      { bypassPlanLimit: staffBypass },
    );
    if (!integrationGate.ok) {
      return { ok: false as const, error: integrationGate.error };
    }

    const displayName =
      typeof input.displayName === "string" && input.displayName.trim()
        ? input.displayName.trim().slice(0, 120)
        : descriptor.displayName;

    const row = await tx.orm.public.Integration.create({
      organizationId,
      providerKey: descriptor.key,
      displayName,
      type: descriptor.type as never,
      status: "CONNECTING",
      authKind: credential?.kind ?? (descriptor.auth.kinds[0] ?? "API_KEY"),
      config: serializeJsonColumn(input.config ?? null),
      capabilities: serializeJsonColumn({
        entities: descriptor.capabilities.entities,
        initialSync: descriptor.capabilities.initialSync,
        incrementalSync: descriptor.capabilities.incrementalSync,
        polling: descriptor.capabilities.polling,
        webhooks: descriptor.capabilities.webhooks,
      }),
      webhookTokenHash: descriptor.capabilities.webhooks
        ? createHash("sha256").update(randomBytes(32)).digest("hex")
        : null,
      createdByUserId: userId,
    });

    await recordIntegrationEvent(tx, {
      organizationId,
      integrationId: row.id,
      actorUserId: userId,
      kind: "CONNECTED",
      message: `Integration "${displayName}" connection initiated.`,
      metadata: { providerKey: descriptor.key, type: descriptor.type },
    });

    return {
      ok: true as const,
      value: toSummary(
        {
          ...row,
          lastSyncAt: null,
          lastSuccessfulSyncAt: null,
          lastSyncError: null,
          recordsProcessed: 0,
          recordsFailed: 0,
          consecutiveFailures: 0,
          createdAt: row.createdAt,
        },
        0,
      ),
    };
  });

  if (!created.ok) return created;

  if (credential) {
    try {
      await credentialVault.storeCredential({
        organizationId,
        integrationId: created.value.id,
        credential,
      });
      await recordIntegrationEvent(db, {
        organizationId,
        integrationId: created.value.id,
        actorUserId: userId,
        kind: "CREDENTIAL_STORED",
        message: "Integration credential stored.",
        metadata: { authKind: credential.kind },
      });
    } catch (error) {
      const safe = toSafeIntegrationError(error);
      await db.orm.public.Integration.where({ id: created.value.id }).update({
        status: "ERROR",
        lastSyncError: safe.message,
      });
      return { ok: false, error: safe.message };
    }
  }

  if (connector.verifyConnection) {
    try {
      const check = await connector.verifyConnection({
        organizationId,
        integrationId: created.value.id,
        providerKey: descriptor.key,
        config: input.config ?? {},
        credential,
      });
      await db.orm.public.Integration.where({ id: created.value.id }).update({
        status: check.ok ? "CONNECTED" : "ERROR",
        lastSyncError: check.ok ? null : (check.detail ?? "Connection check failed."),
      });
    } catch (error) {
      const safe = toSafeIntegrationError(error);
      await db.orm.public.Integration.where({ id: created.value.id }).update({
        status: "ERROR",
        lastSyncError: safe.message,
      });
    }
  } else {
    await db.orm.public.Integration.where({ id: created.value.id }).update({
      status: "CONNECTED",
    });
  }

  const refreshed = await getIntegrationForOrganization(
    userId,
    organizationId,
    created.value.id,
  );
  return { ok: true, value: refreshed ?? created.value };
}

export async function disconnectIntegration(
  userId: string,
  organizationId: string,
  integrationId: string,
): Promise<OperationResult<{ id: string }>> {
  const membership = await authorizeOrgAdmin(userId, organizationId);
  if (!membership || !isUuid(integrationId)) {
    return {
      ok: false,
      error: "Only organization owners and admins can manage integrations.",
    };
  }

  await connectDatabase();

  // Best-effort provider-side token revocation for OAuth connections.
  // The plaintext token must be read before the transaction revokes the
  // stored credential; revocation failure never blocks local disconnect.
  const preIntegration = await db.orm.public.Integration.where({
    organizationId,
    id: integrationId,
  }).first();
  const disconnectConnector = preIntegration
    ? getConnector(preIntegration.providerKey)
    : null;
  let oauthAccessToken: string | null = null;
  if (disconnectConnector?.oauth?.revokeToken && preIntegration) {
    try {
      const stored = await credentialVault.retrieveCredential({
        organizationId,
        integrationId,
      });
      if (stored.kind === "OAUTH2") oauthAccessToken = stored.accessToken;
    } catch {
      // No readable credential — nothing to revoke provider-side.
    }
  }

  const disconnectResult: OperationResult<{ id: string }> =
    await db.transaction(async (tx) => {
    const integration = await tx.orm.public.Integration.where({
      organizationId,
      id: integrationId,
    })
      .forNoKeyUpdate()
      .first();
    if (!integration) {
      return { ok: false, error: "Integration not found." };
    }
    if (integration.status === "DISCONNECTED") {
      return { ok: true, value: { id: integration.id } };
    }

    await tx.orm.public.Integration.where({ id: integration.id }).update({
      status: "DISCONNECTED",
      lastSyncError: null,
    });

    const credential = await tx.orm.public.IntegrationCredential.where({
      organizationId,
      integrationId: integration.id,
    }).first();
    if (credential) {
      await tx.orm.public.IntegrationCredential.where({ id: credential.id }).update({
        revokedAt: new Date(),
      });
      await recordIntegrationEvent(tx, {
        organizationId,
        integrationId: integration.id,
        actorUserId: userId,
        kind: "CREDENTIAL_REVOKED",
        message: "Integration credential revoked on disconnect.",
      });
    }

    await recordIntegrationEvent(tx, {
      organizationId,
      integrationId: integration.id,
      actorUserId: userId,
      kind: "DISCONNECTED",
      message: `Integration "${integration.displayName}" disconnected.`,
    });

    return { ok: true, value: { id: integration.id } };
  });

  if (
    disconnectResult.ok &&
    oauthAccessToken &&
    disconnectConnector?.oauth?.revokeToken &&
    preIntegration
  ) {
    try {
      await disconnectConnector.oauth.revokeToken({
        token: oauthAccessToken,
        ctx: {
          organizationId,
          integrationId,
          providerKey: preIntegration.providerKey,
          config: parseJsonColumn(preIntegration.config),
        },
      });
    } catch {
      // Provider-side revocation is best-effort; local state is already
      // disconnected and the credential revoked.
    }
  }

  return disconnectResult;
}

export async function storeIntegrationCredential(
  userId: string,
  organizationId: string,
  integrationId: string,
  credentialInput: unknown,
): Promise<OperationResult<{ hint: string | null }>> {
  const membership = await authorizeOrgAdmin(userId, organizationId);
  if (!membership || !isUuid(integrationId)) {
    return {
      ok: false,
      error: "Only organization owners and admins can manage integrations.",
    };
  }

  const parsed = parseIntegrationCredentialInput(
    credentialInput as Parameters<typeof parseIntegrationCredentialInput>[0],
  );
  if (!parsed.ok) return { ok: false, error: parsed.error };

  await connectDatabase();
  const integration = await db.orm.public.Integration.where({
    organizationId,
    id: integrationId,
  }).first();
  if (!integration || integration.status === "DISCONNECTED") {
    return { ok: false, error: "Integration not found or disconnected." };
  }

  const connector = getConnector(integration.providerKey);
  if (
    connector &&
    !connector.descriptor.auth.kinds.includes(parsed.credential.kind)
  ) {
    return {
      ok: false,
      error: `Provider "${connector.descriptor.displayName}" does not support ${parsed.credential.kind} authentication.`,
    };
  }

  try {
    const metadata = await credentialVault.storeCredential({
      organizationId,
      integrationId: integration.id,
      credential: parsed.credential,
    });
    await recordIntegrationEvent(db, {
      organizationId,
      integrationId: integration.id,
      actorUserId: userId,
      kind: "CREDENTIAL_ROTATED",
      message: "Integration credential stored.",
      metadata: { authKind: metadata.kind, hint: metadata.hint },
    });
    return { ok: true, value: { hint: metadata.hint } };
  } catch (error) {
    const safe = toSafeIntegrationError(error);
    return { ok: false, error: safe.message };
  }
}

/**
 * Connects an organization to a provider with a customer-supplied API
 * token (non-OAuth credential kinds such as API_KEY_BEARER). Reuses the
 * existing connection row, AES-256-GCM credential vault, connection
 * verification, and initial sync pipeline. Never creates a second
 * Integration row for the same provider; ERROR/CONNECTING/DISCONNECTED
 * rows are re-verified in place so a bad token can be replaced safely.
 */
export async function connectIntegrationWithApiToken(
  userId: string,
  organizationId: string,
  input: {
    providerKey: string;
    credential?: unknown;
    displayName?: string;
    config?: Record<string, unknown>;
  },
): Promise<
  OperationResult<{
    integration: IntegrationSummary;
    sync: {
      runId: string;
      status: string;
      recordsSeen: number;
      recordsCreated: number;
      recordsUpdated: number;
      recordsFailed: number;
    } | null;
    verifyDetail: string | null;
  }>
> {
  const membership = await authorizeOrgAdmin(userId, organizationId);
  if (!membership) {
    return {
      ok: false,
      error: "Only organization owners and admins can manage integrations.",
    };
  }

  const connector = getConnector(input.providerKey);
  if (!connector) {
    return {
      ok: false,
      error: `No connector is registered for provider "${input.providerKey}".`,
    };
  }
  const descriptor = connector.descriptor;

  const parsed = parseIntegrationCredentialInput(
    input.credential as Parameters<typeof parseIntegrationCredentialInput>[0],
  );
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const credential = parsed.credential;
  if (credential.kind === "OAUTH2") {
    return {
      ok: false,
      error: "OAuth connections must use the provider sign-in flow.",
    };
  }
  if (!descriptor.auth.kinds.includes(credential.kind)) {
    return {
      ok: false,
      error: `Provider "${descriptor.displayName}" does not support ${credential.kind} authentication.`,
    };
  }

  await connectDatabase();

  const rows = await db.orm.public.Integration.where({
    organizationId,
    providerKey: descriptor.key,
  }).all();
  const existing =
    rows.find((row) => row.status !== "DISCONNECTED") ?? rows[0] ?? null;

  if (!existing) {
    const created = await createIntegrationConnection(
      userId,
      organizationId,
      {
        providerKey: descriptor.key,
        displayName: input.displayName,
        config: input.config,
        credential: input.credential,
      },
    );
    if (!created.ok) return created;
    const integration = created.value;
    if (integration.status !== "CONNECTED") {
      return {
        ok: true,
        value: {
          integration,
          sync: null,
          verifyDetail: integration.lastSyncError,
        },
      };
    }
    const sync = await runSyncForIntegration(
      userId,
      organizationId,
      integration.id,
      "INITIAL",
    );
    const refreshed = await getIntegrationForOrganization(
      userId,
      organizationId,
      integration.id,
    );
    if (!refreshed) {
      return { ok: false, error: "Integration state could not be reloaded." };
    }
    return {
      ok: true,
      value: {
        integration: refreshed,
        sync: sync.ok ? sync.value : null,
        verifyDetail: null,
      },
    };
  }

  if (["CONNECTED", "SYNCING", "DEGRADED"].includes(existing.status)) {
    return {
      ok: false,
      error: `"${descriptor.displayName}" is already connected. Disconnect it before replacing credentials.`,
    };
  }

  if (existing.status === "DISCONNECTED") {
    await db.orm.public.Integration.where({ id: existing.id }).update({
      status: "CONNECTING",
      lastSyncError: null,
    });
  }

  const stored = await storeIntegrationCredential(
    userId,
    organizationId,
    existing.id,
    input.credential,
  );
  if (!stored.ok) return stored;

  // Non-secret provider options (e.g. McLeod tenant/environment) are part of
  // the connection configuration, so a reconnect may update them.
  let config = parseJsonColumn(existing.config);
  if (input.config && Object.keys(input.config).length > 0) {
    config = input.config;
    await db.orm.public.Integration.where({ id: existing.id }).update({
      config: serializeJsonColumn(input.config),
    });
  }
  let connected = true;
  let verifyDetail: string | null = null;
  if (connector.verifyConnection) {
    try {
      const check = await connector.verifyConnection({
        organizationId,
        integrationId: existing.id,
        providerKey: descriptor.key,
        config,
        credential,
      });
      connected = check.ok;
      verifyDetail = check.ok
        ? null
        : (check.detail ?? "Connection check failed.");
    } catch (error) {
      connected = false;
      verifyDetail = toSafeIntegrationError(error).message;
    }
  }

  await db.orm.public.Integration.where({ id: existing.id }).update({
    status: connected ? "CONNECTED" : "ERROR",
    lastSyncError: verifyDetail,
  });
  await recordIntegrationEvent(db, {
    organizationId,
    integrationId: existing.id,
    actorUserId: userId,
    kind: "CONFIG_UPDATED",
    message: connected
      ? `Integration "${existing.displayName}" reconnected with updated credentials.`
      : `Connection check failed for "${existing.displayName}": ${verifyDetail}`,
    metadata: { providerKey: descriptor.key, connected },
  });

  if (!connected) {
    const refreshed = await getIntegrationForOrganization(
      userId,
      organizationId,
      existing.id,
    );
    if (!refreshed) {
      return { ok: false, error: "Integration state could not be reloaded." };
    }
    return {
      ok: true,
      value: { integration: refreshed, sync: null, verifyDetail },
    };
  }

  const sync = await runSyncForIntegration(
    userId,
    organizationId,
    existing.id,
    "INITIAL",
  );
  const refreshed = await getIntegrationForOrganization(
    userId,
    organizationId,
    existing.id,
  );
  if (!refreshed) {
    return { ok: false, error: "Integration state could not be reloaded." };
  }
  return {
    ok: true,
    value: {
      integration: refreshed,
      sync: sync.ok ? sync.value : null,
      verifyDetail: null,
    },
  };
}

const OAUTH_PENDING_CONFIG_KEY = "oauthPending";

function oauthPendingFromConfig(
  config: Record<string, unknown>,
): { stateHash: string; expiresAt: string } | null {
  const pending = config[OAUTH_PENDING_CONFIG_KEY];
  if (typeof pending !== "object" || pending === null) return null;
  const record = pending as Record<string, unknown>;
  if (
    typeof record["stateHash"] !== "string" ||
    typeof record["expiresAt"] !== "string"
  ) {
    return null;
  }
  return { stateHash: record["stateHash"], expiresAt: record["expiresAt"] };
}

/**
 * Starts an OAuth 2.0 authorization-code flow for a provider connector.
 * Creates the Integration row (status CONNECTING) when none exists, stores
 * a single-use signed state hash in the integration config, and returns
 * the provider authorization URL to redirect the user to.
 */
export async function startIntegrationOAuth(
  userId: string,
  organizationId: string,
  providerKey: string,
  redirectUri: string,
): Promise<
  OperationResult<{ authorizationUrl: string; integrationId: string }>
> {
  const membership = await authorizeOrgAdmin(userId, organizationId);
  if (!membership) {
    return {
      ok: false,
      error: "Only organization owners and admins can manage integrations.",
    };
  }

  const connector = getConnector(providerKey);
  const oauth = connector?.oauth;
  if (!connector || !oauth) {
    return {
      ok: false,
      error: `Provider "${providerKey}" does not support OAuth connections.`,
    };
  }
  const descriptor = connector.descriptor;
  if (!oauth.isConfigured()) {
    return {
      ok: false,
      error: `OAuth is not configured for ${descriptor.displayName}. Provider app credentials are required.`,
    };
  }

  await connectDatabase();

  const existing = await db.orm.public.Integration.where({
    organizationId,
    providerKey,
  }).first();

  let integrationId: string;
  let baseConfig: Record<string, unknown> = {};

  if (existing) {
    if (
      existing.status === "CONNECTED" ||
      existing.status === "SYNCING" ||
      existing.status === "DEGRADED"
    ) {
      return {
        ok: false,
        error: `${descriptor.displayName} is already connected. Disconnect it before reconnecting.`,
      };
    }
    integrationId = existing.id;
    baseConfig = parseJsonColumn(existing.config);
  } else {
    const staffBypass = await staffBypassesIntegrationLimit(userId);
    const created = await db.transaction(async (tx) => {
      const organization = await tx.orm.public.Organization.where({
        id: organizationId,
      })
        .forNoKeyUpdate()
        .first();
      if (!organization) {
        return {
          ok: false as const,
          error: "The selected organization was not found.",
        };
      }
      const integrationGate = await assertIntegrationSlotAvailable(
        tx,
        organizationId,
        { bypassPlanLimit: staffBypass },
      );
      if (!integrationGate.ok) {
        return { ok: false as const, error: integrationGate.error };
      }
      const row = await tx.orm.public.Integration.create({
        organizationId,
        providerKey: descriptor.key,
        displayName: descriptor.displayName,
        type: descriptor.type as never,
        status: "CONNECTING",
        authKind: "OAUTH2" as never,
        capabilities: serializeJsonColumn({
          entities: descriptor.capabilities.entities,
          initialSync: descriptor.capabilities.initialSync,
          incrementalSync: descriptor.capabilities.incrementalSync,
          polling: descriptor.capabilities.polling,
          webhooks: descriptor.capabilities.webhooks,
        }),
        webhookTokenHash: descriptor.capabilities.webhooks
          ? createHash("sha256").update(randomBytes(32)).digest("hex")
          : null,
        createdByUserId: userId,
      });
      await recordIntegrationEvent(tx, {
        organizationId,
        integrationId: row.id,
        actorUserId: userId,
        kind: "CONFIG_UPDATED",
        message: `OAuth connection to "${descriptor.displayName}" initiated.`,
        metadata: { providerKey: descriptor.key, flow: "oauth" },
      });
      return { ok: true as const, value: row };
    });
    if (!created.ok) return created;
    integrationId = created.value.id;
  }

  const state = createOAuthState({
    integrationId,
    organizationId,
    providerKey,
  });
  const mergedConfig = {
    ...baseConfig,
    [OAUTH_PENDING_CONFIG_KEY]: {
      stateHash: state.stateHash,
      expiresAt: state.expiresAt.toISOString(),
    },
  };

  await db.orm.public.Integration.where({
    organizationId,
    id: integrationId,
  }).update({
    status: "CONNECTING",
    authKind: "OAUTH2" as never,
    config: serializeJsonColumn(mergedConfig),
    lastSyncError: null,
  });

  if (existing) {
    await recordIntegrationEvent(db, {
      organizationId,
      integrationId,
      actorUserId: userId,
      kind: "CONFIG_UPDATED",
      message: `OAuth reconnection to "${descriptor.displayName}" initiated.`,
      metadata: { providerKey: descriptor.key, flow: "oauth" },
    });
  }

  const ctx = {
    organizationId,
    integrationId,
    providerKey,
    config: mergedConfig,
  };
  const authorizationUrl = oauth.buildAuthorizationUrl({
    redirectUri,
    state: state.state,
    ctx,
  });

  return { ok: true, value: { authorizationUrl, integrationId } };
}

export type CompleteOAuthResult =
  | { ok: true; value: { organizationId: string; integrationId: string } }
  | { ok: false; error: string; organizationId?: string };

/**
 * Completes an OAuth flow: verifies the signed state (single-use via the
 * stored hash), exchanges the code for tokens, stores the credential
 * encrypted, verifies the connection, and marks the integration CONNECTED.
 */
export async function completeIntegrationOAuth(input: {
  userId: string;
  providerKey: string;
  state: string;
  code: string;
  redirectUri: string;
}): Promise<CompleteOAuthResult> {
  const payload = verifyOAuthState(input.state);
  if (!payload || payload.providerKey !== input.providerKey) {
    return { ok: false, error: "The OAuth state is invalid or has expired." };
  }
  const { organizationId, integrationId } = payload;

  const connector = getConnector(input.providerKey);
  const oauth = connector?.oauth;
  if (!connector || !oauth) {
    return {
      ok: false,
      error: "This provider no longer supports OAuth connections.",
      organizationId,
    };
  }

  await connectDatabase();
  const integration = await db.orm.public.Integration.where({
    organizationId,
    id: integrationId,
  }).first();
  if (!integration || integration.status === "DISCONNECTED") {
    return {
      ok: false,
      error: "The integration for this OAuth flow was not found.",
      organizationId,
    };
  }

  // Persist callback failures so a stuck CONNECTING integration carries a
  // diagnosable error instead of looking identical to an abandoned flow.
  const failWith = async (error: string): Promise<CompleteOAuthResult> => {
    await db.orm.public.Integration.where({
      organizationId,
      id: integrationId,
    }).update({ lastSyncError: error });
    await recordIntegrationEvent(db, {
      organizationId,
      integrationId,
      kind: "CONFIG_UPDATED",
      message: `OAuth completion failed: ${error}`,
      metadata: { providerKey: input.providerKey, flow: "oauth-callback" },
    });
    return { ok: false, error, organizationId };
  };

  const config = parseJsonColumn(integration.config);
  const pending = oauthPendingFromConfig(config);
  const stateHash = createHash("sha256").update(input.state).digest("hex");
  if (
    !pending ||
    pending.stateHash !== stateHash ||
    Date.parse(pending.expiresAt) <= Date.now()
  ) {
    return failWith("The OAuth state is invalid, expired, or already used.");
  }

  const membership = await authorizeOrgAdmin(input.userId, organizationId);
  if (!membership) {
    return failWith(
      "Only organization owners and admins can complete connections.",
    );
  }

  const ctx = {
    organizationId,
    integrationId,
    providerKey: input.providerKey,
    config,
  };

  let tokens;
  try {
    tokens = await oauth.exchangeCode({
      code: input.code,
      redirectUri: input.redirectUri,
      ctx,
    });
  } catch (error) {
    const safe = toSafeIntegrationError(error);
    return failWith(`OAuth authorization failed: ${safe.message}`);
  }

  const credential: IntegrationCredentialPayload = {
    kind: "OAUTH2",
    accessToken: tokens.accessToken,
    ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
    ...(tokens.expiresAt ? { expiresAt: tokens.expiresAt } : {}),
  };

  try {
    await credentialVault.storeCredential({
      organizationId,
      integrationId,
      credential,
    });
  } catch (error) {
    const safe = toSafeIntegrationError(error);
    return failWith(safe.message);
  }

  // Consume the pending state so it cannot be replayed.
  const { [OAUTH_PENDING_CONFIG_KEY]: _consumed, ...restConfig } = config;
  await db.orm.public.Integration.where({
    organizationId,
    id: integrationId,
  }).update({ config: serializeJsonColumn(restConfig) });

  const descriptor = connector.descriptor;
  let connected = true;
  let detail: string | null = null;
  if (connector.verifyConnection) {
    try {
      const check = await connector.verifyConnection({
        organizationId,
        integrationId,
        providerKey: input.providerKey,
        config,
        credential,
      });
      connected = check.ok;
      detail = check.ok ? null : (check.detail ?? "Connection check failed.");
    } catch (error) {
      connected = false;
      detail = toSafeIntegrationError(error).message;
    }
  }

  await db.orm.public.Integration.where({
    organizationId,
    id: integrationId,
  }).update({
    status: connected ? "CONNECTED" : "ERROR",
    lastSyncError: detail,
  });

  await recordIntegrationEvent(db, {
    organizationId,
    integrationId,
    actorUserId: input.userId,
    kind: "CREDENTIAL_STORED",
    message: "OAuth credential stored.",
    metadata: { authKind: "OAUTH2", providerKey: input.providerKey },
  });
  await recordIntegrationEvent(db, {
    organizationId,
    integrationId,
    actorUserId: input.userId,
    kind: connected ? "CONNECTED" : "CONFIG_UPDATED",
    message: connected
      ? `"${descriptor.displayName}" connected via OAuth.`
      : `"${descriptor.displayName}" OAuth completed but verification failed.`,
    metadata: { providerKey: input.providerKey, detail },
  });

  return { ok: true, value: { organizationId, integrationId } };
}

const syncBackend: SyncBackend = {
  async beginSyncRun(input) {
    await connectDatabase();
    const run = await db.orm.public.IntegrationSyncRun.create({
      organizationId: input.organizationId,
      integrationId: input.integrationId,
      trigger: input.trigger as never,
      status: "RUNNING",
      cursorBefore: input.cursorBefore,
      initiatedByUserId: input.initiatedByUserId ?? null,
    });
    return {
      id: run.id,
      trigger: run.trigger as SyncTrigger,
      cursorBefore: run.cursorBefore,
      status: "RUNNING",
    };
  },

  async finishSyncRun(input) {
    await connectDatabase();
    await db.orm.public.IntegrationSyncRun.where({ id: input.runId }).update({
      status: input.status as never,
      cursorAfter: input.cursorAfter,
      recordsSeen: input.recordsSeen,
      recordsCreated: input.recordsCreated,
      recordsUpdated: input.recordsUpdated,
      recordsFailed: input.recordsFailed,
      errorCode: input.errorCode ?? null,
      errorSummary: input.errorSummary ?? null,
      finishedAt: new Date(),
    });
  },

  async upsertExternalRecord(input) {
    await connectDatabase();
    const existing = await db.orm.public.ExternalRecord.where({
      organizationId: input.organizationId,
      providerKey: input.providerKey,
      entityKind: input.entityKind as never,
      externalId: input.externalId,
    }).first();

    if (!existing) {
      const created = await db.orm.public.ExternalRecord.create({
        organizationId: input.organizationId,
        integrationId: input.integrationId,
        providerKey: input.providerKey,
        entityKind: input.entityKind as never,
        externalId: input.externalId,
        checksum: input.checksum,
        payload: JSON.stringify(input.payload),
        lastSyncedAt: new Date(),
      });
      return { outcome: "created", recordId: created.id, previousPayload: null };
    }

    if (existing.checksum === input.checksum) {
      await db.orm.public.ExternalRecord.where({ id: existing.id }).update({
        lastSyncedAt: new Date(),
      });
      return { outcome: "unchanged" };
    }

    await db.orm.public.ExternalRecord.where({ id: existing.id }).update({
      checksum: input.checksum,
      payload: JSON.stringify(input.payload),
      lastSyncedAt: new Date(),
    });
    return {
      outcome: "updated",
      recordId: existing.id,
      previousPayload: existing.payload,
    };
  },

  async setSyncCursor(input) {
    await connectDatabase();
    await db.orm.public.Integration.where({
      organizationId: input.organizationId,
      id: input.integrationId,
    }).update({
      syncCursor: input.cursor,
      lastSyncAt: input.lastSyncAt,
      lastSuccessfulSyncAt: input.lastSuccessfulSyncAt,
      lastSyncError: input.lastSyncError,
      consecutiveFailures: input.consecutiveFailures,
      status: input.status as never,
    });
  },
};

export async function runSyncForIntegration(
  userId: string,
  organizationId: string,
  integrationId: string,
  trigger: SyncTrigger,
): Promise<OperationResult<{
  runId: string;
  status: string;
  recordsSeen: number;
  recordsCreated: number;
  recordsUpdated: number;
  recordsFailed: number;
}>> {
  const membership = await authorizeOrgAdmin(userId, organizationId);
  if (!membership || !isUuid(integrationId)) {
    return { ok: false, error: "Integration not found." };
  }

  return runSyncForIntegrationInternal({
    organizationId,
    integrationId,
    trigger,
    initiatedByUserId: userId,
  });
}

type SyncRunResult = {
  runId: string;
  status: string;
  recordsSeen: number;
  recordsCreated: number;
  recordsUpdated: number;
  recordsFailed: number;
};

/**
 * Core sync pipeline shared by the user-initiated path and the scheduled
 * dispatcher. Performs NO user authorization — callers must authorize
 * (org admin for manual syncs) or be a trusted system entry point (cron).
 * `initiatedByUserId` is null for scheduled runs; it is recorded on the
 * sync run and integration event for observability.
 */
async function runSyncForIntegrationInternal(input: {
  organizationId: string;
  integrationId: string;
  trigger: SyncTrigger;
  initiatedByUserId?: string | null;
  retry?: RetryPolicy;
}): Promise<OperationResult<SyncRunResult>> {
  const { organizationId, integrationId, trigger } = input;
  const initiatedByUserId = input.initiatedByUserId ?? null;

  await connectDatabase();
  const integration = await db.orm.public.Integration.where({
    organizationId,
    id: integrationId,
  }).first();
  if (!integration || integration.status === "DISCONNECTED") {
    return { ok: false, error: "Integration not found or disconnected." };
  }

  const connector = getConnector(integration.providerKey);
  if (!connector) {
    return {
      ok: false,
      error: `No connector is registered for provider "${integration.providerKey}".`,
    };
  }

  let credential: IntegrationCredentialPayload | null = null;
  if (connector.descriptor.auth.requiresCredential) {
    try {
      credential = await credentialVault.retrieveCredential({
        organizationId,
        integrationId: integration.id,
      });
    } catch (error) {
      const safe = toSafeIntegrationError(error);
      return { ok: false, error: safe.message };
    }
  }

  // OAuth token refresh: when the stored OAUTH2 credential is expired or
  // near expiry and the connector supports refresh, exchange the refresh
  // token before syncing and persist the rotated credential.
  if (
    credential?.kind === "OAUTH2" &&
    connector.oauth?.refreshToken &&
    isOAuthCredentialExpiring(credential.expiresAt)
  ) {
    if (!credential.refreshToken) {
      return {
        ok: false,
        error:
          "The OAuth credential is expired and no refresh token is stored. Reconnect the integration.",
      };
    }
    try {
      const refreshed = await connector.oauth.refreshToken({
        refreshToken: credential.refreshToken,
        ctx: {
          organizationId,
          integrationId: integration.id,
          providerKey: integration.providerKey,
          config: parseJsonColumn(integration.config),
        },
      });
      credential = {
        kind: "OAUTH2",
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken ?? credential.refreshToken,
        expiresAt: refreshed.expiresAt ?? credential.expiresAt,
      };
      await credentialVault.storeCredential({
        organizationId,
        integrationId: integration.id,
        credential,
      });
      await recordIntegrationEvent(db, {
        organizationId,
        integrationId: integration.id,
        kind: "CREDENTIAL_ROTATED",
        message: "OAuth access token refreshed.",
        metadata: { providerKey: integration.providerKey },
      });
    } catch (error) {
      const safe = toSafeIntegrationError(error);
      return {
        ok: false,
        error: `OAuth token refresh failed: ${safe.message}`,
      };
    }
  }

  const outcome = await runIntegrationSync({
    connector,
    backend: syncBackend,
    organizationId,
    integrationId: integration.id,
    providerKey: integration.providerKey,
    config: parseJsonColumn(integration.config),
    credential,
    trigger,
    cursor: integration.syncCursor,
    initiatedByUserId,
    retry: input.retry,
  });

  const materialization = await materializeChangedRecords({
    organizationId,
    integrationId: integration.id,
    providerKey: integration.providerKey,
    changedRecords: outcome.changedRecords ?? [],
  });

  const fleetLinkRefs = (outcome.changedRecords ?? []).filter(
    (ref) =>
      (ref.entityKind === "TRUCK" || ref.entityKind === "DRIVER") &&
      typeof ref.recordId === "string",
  );
  const fleetLink =
    fleetLinkRefs.length > 0
      ? await linkFleetEntities({
          organizationId,
          integrationId: integration.id,
          providerKey: integration.providerKey,
          refs: fleetLinkRefs,
        }).catch((error) => ({
          error: toSafeIntegrationError(error).message,
        }))
      : null;

  // Connector-emitted operational signals resolve through the entity links
  // established above (new TRUCK/DRIVER records link in the same sync).
  let signalIngest = null;
  if (outcome.signals && outcome.signals.length > 0) {
    try {
      signalIngest = await ingestConnectorSignals({
        organizationId,
        integrationId: integration.id,
        providerKey: integration.providerKey,
        signals: outcome.signals,
      });
    } catch (error) {
      signalIngest = { error: toSafeIntegrationError(error).message };
    }
  }

  await db.orm.public.Integration.where({
    organizationId,
    id: integration.id,
  }).update({
    recordsProcessed: integration.recordsProcessed + outcome.recordsSeen,
    recordsFailed: integration.recordsFailed + outcome.recordsFailed,
  });

  await recordIntegrationEvent(db, {
    organizationId,
    integrationId: integration.id,
    actorUserId: initiatedByUserId,
    kind:
      outcome.status === "SUCCEEDED"
        ? "SYNC_COMPLETED"
        : "SYNC_FAILED",
    message: `Sync ${outcome.status.toLowerCase()}: ${outcome.recordsSeen} seen, ${outcome.recordsFailed} failed.`,
    metadata: {
      runId: outcome.runId,
      trigger,
      recordsSeen: outcome.recordsSeen,
      recordsCreated: outcome.recordsCreated,
      recordsUpdated: outcome.recordsUpdated,
      recordsFailed: outcome.recordsFailed,
      error: outcome.error,
      materialization,
      fleetLink,
      signalIngest,
      feedWarnings: outcome.warnings ?? [],
    },
  });

  return { ok: true, value: outcome };
}

export type ScheduledSyncDispatchSummary = {
  evaluated: number;
  due: number;
  dispatched: number;
  succeeded: number;
  failed: number;
  skipped: { integrationId: string; reason: string }[];
  results: {
    integrationId: string;
    organizationId: string;
    status: string;
    error?: string;
  }[];
};

/**
 * Provider-agnostic scheduled sync dispatcher. Finds integrations that
 * are CONNECTED or DEGRADED, supported by a polling-capable connector,
 * past their expected sync interval, and not already running — then runs
 * each through the same sync pipeline as manual syncs with the SCHEDULED
 * trigger and bounded retry. No user authorization: this is a trusted
 * system entry point invoked only by the cron route after it has
 * authenticated the request.
 *
 * Syncs are dispatched sequentially to bound provider load and avoid
 * overlapping runs for the same integration within one invocation.
 */
export async function runDueScheduledIntegrationSyncs(options?: {
  now?: Date;
  limit?: number;
  retry?: RetryPolicy;
}): Promise<ScheduledSyncDispatchSummary> {
  const now = options?.now ?? new Date();
  const limit = Math.min(Math.max(options?.limit ?? 25, 1), 100);
  const summary: ScheduledSyncDispatchSummary = {
    evaluated: 0,
    due: 0,
    dispatched: 0,
    succeeded: 0,
    failed: 0,
    skipped: [],
    results: [],
  };

  await connectDatabase();
  const [connected, degraded] = await Promise.all([
    db.orm.public.Integration.where({ status: "CONNECTED" }).all(),
    db.orm.public.Integration.where({ status: "DEGRADED" }).all(),
  ]);
  const candidates = [...connected, ...degraded];

  for (const integration of candidates) {
    if (summary.dispatched >= limit) break;
    summary.evaluated += 1;

    const connector = getConnector(integration.providerKey);
    const intervalMinutes = getProviderSyncIntervalMinutes(
      integration.providerKey,
    );

    // A RUNNING sync younger than the stale threshold blocks scheduling;
    // an older one is treated as orphaned (e.g. the function was killed)
    // so the integration cannot be locked out permanently.
    const STALE_RUNNING_SYNC_MS = 30 * 60 * 1000;
    const runningRun = await db.orm.public.IntegrationSyncRun.where({
      organizationId: integration.organizationId,
      integrationId: integration.id,
      status: "RUNNING",
    })
      .orderBy((run) => run.startedAt.desc())
      .first();
    const hasActiveRun =
      runningRun !== null &&
      now.getTime() - runningRun.startedAt.getTime() <
        STALE_RUNNING_SYNC_MS;

    const candidate: ScheduleCandidate = {
      integrationId: integration.id,
      organizationId: integration.organizationId,
      providerKey: integration.providerKey,
      status: integration.status,
      lastSyncAt: integration.lastSyncAt,
      hasRunningSync: hasActiveRun,
    };

    const decision = isIntegrationDueForScheduledSync({
      candidate,
      connector,
      intervalMinutes,
      now,
    });
    if (!decision.due) {
      summary.skipped.push({
        integrationId: integration.id,
        reason: decision.reason,
      });
      continue;
    }

    summary.due += 1;
    summary.dispatched += 1;

    const result = await runSyncForIntegrationInternal({
      organizationId: integration.organizationId,
      integrationId: integration.id,
      trigger: "SCHEDULED",
      initiatedByUserId: null,
      retry: options?.retry ?? DEFAULT_SYNC_RETRY_POLICY,
    });

    if (!result.ok) {
      summary.failed += 1;
      summary.results.push({
        integrationId: integration.id,
        organizationId: integration.organizationId,
        status: "ERROR",
        error: result.error,
      });
      continue;
    }

    const succeeded = result.value.status === "SUCCEEDED";
    if (succeeded) summary.succeeded += 1;
    else summary.failed += 1;
    summary.results.push({
      integrationId: integration.id,
      organizationId: integration.organizationId,
      status: result.value.status,
    });
  }

  return summary;
}

async function materializeChangedRecords(input: {
  organizationId: string;
  integrationId: string;
  providerKey: string;
  changedRecords: {
    entityKind: string;
    externalId: string;
    recordId: string;
    previousPayload: string | null;
  }[];
}): Promise<Record<string, unknown> | null> {
  if (input.changedRecords.length === 0) return null;
  const mapper = getOperationalMapper(input.providerKey);
  if (!mapper) return null;

  const refs = input.changedRecords
    .filter(
      (ref) =>
        (ref.entityKind === "LOAD" ||
          ref.entityKind === "DELIVERY" ||
          ref.entityKind === "TRUCK" ||
          ref.entityKind === "DRIVER") &&
        typeof ref.recordId === "string",
    )
    .map((ref) => ({
      providerKey: input.providerKey,
      entityKind: ref.entityKind as "LOAD" | "DELIVERY" | "TRUCK" | "DRIVER",
      externalId: ref.externalId,
      recordId: ref.recordId,
      previousPayload: ref.previousPayload,
    }));

  if (refs.length === 0) return null;

  try {
    const result = await materializeExternalRecords({
      repository: createConnectedDataRepository(),
      mapper,
      organizationId: input.organizationId,
      integrationId: input.integrationId,
      providerKey: input.providerKey,
      refs,
    });
    return { ...result };
  } catch (error) {
    const safe = toSafeIntegrationError(error);
    return { error: safe.message };
  }
}

export async function listSyncRunsForIntegration(
  userId: string,
  organizationId: string,
  integrationId: string,
  limit = 20,
) {
  const membership = await authorizeOrgRead(userId, organizationId);
  if (!membership || !isUuid(integrationId)) return [];
  await connectDatabase();
  const runs = await db.orm.public.IntegrationSyncRun.where({
    organizationId,
    integrationId,
  })
    .orderBy((run) => run.startedAt.desc())
    .limit(Math.min(Math.max(limit, 1), 100))
    .all();
  return runs.map((run) => ({
    id: run.id,
    trigger: run.trigger,
    status: run.status,
    recordsSeen: run.recordsSeen,
    recordsCreated: run.recordsCreated,
    recordsUpdated: run.recordsUpdated,
    recordsFailed: run.recordsFailed,
    errorCode: run.errorCode,
    errorSummary: run.errorSummary,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
  }));
}

export async function listIntegrationEventsForOrganization(
  userId: string,
  organizationId: string,
  integrationId?: string,
  limit = 50,
) {
  const membership = await authorizeOrgRead(userId, organizationId);
  if (!membership) return [];
  await connectDatabase();
  const base = db.orm.public.IntegrationEvent.where(
    integrationId && isUuid(integrationId)
      ? { organizationId, integrationId }
      : { organizationId },
  );
  const events = await base
    .orderBy((event) => event.createdAt.desc())
    .limit(Math.min(Math.max(limit, 1), 200))
    .all();
  return events.map((event) => ({
    id: event.id,
    integrationId: event.integrationId,
    actorUserId: event.actorUserId,
    kind: event.kind,
    message: event.message,
    metadata: parseJsonColumn(event.metadata),
    createdAt: event.createdAt.toISOString(),
  }));
}

/**
 * Read-only integration detail for TRUXERA internal staff surfaces.
 *
 * INTENTIONALLY performs no organization-membership check: callers must
 * already be authorized as TRUXERA staff (requireTruxeraStaff /
 * resolveTruxeraStaffAccess). This is the cross-organization staff view —
 * customer OWNER/ADMIN roles must never reach it. Only non-secret fields
 * are returned: credential ciphertext/tokens are never selected, config is
 * reduced to the STAFF_SAFE_CONFIG_KEYS whitelist, and error text passes
 * through redaction before leaving the data layer.
 */
export async function getIntegrationDetailForStaff(integrationId: string) {
  if (!isUuid(integrationId)) return null;
  await connectDatabase();

  const integration = await db.orm.public.Integration.where({
    id: integrationId,
  }).first();
  if (!integration) return null;

  const [organization, credential, runs, events, linkedRecords] =
    await Promise.all([
      db.orm.public.Organization.where({
        id: integration.organizationId,
      }).first(),
      db.orm.public.IntegrationCredential.where({
        organizationId: integration.organizationId,
        integrationId: integration.id,
      })
        .select("hint", "expiresAt", "revokedAt")
        .first(),
      db.orm.public.IntegrationSyncRun.where({
        organizationId: integration.organizationId,
        integrationId: integration.id,
      })
        .orderBy((run) => run.startedAt.desc())
        .limit(10)
        .all(),
      db.orm.public.IntegrationEvent.where({
        organizationId: integration.organizationId,
        integrationId: integration.id,
      })
        .orderBy((event) => event.createdAt.desc())
        .limit(20)
        .all(),
      countLinkedRecords(integration.organizationId, integration.id),
    ]);

  if (!organization) return null;

  return {
    integration: {
      id: integration.id,
      providerKey: integration.providerKey,
      displayName: integration.displayName,
      type: integration.type,
      status: integration.status,
      health: computeIntegrationHealth({
        status: integration.status as never,
        lastSuccessfulSyncAt: integration.lastSuccessfulSyncAt,
        lastSyncError: integration.lastSyncError,
        consecutiveFailures: integration.consecutiveFailures,
      }),
      authKind: integration.authKind,
      createdAt: integration.createdAt.toISOString(),
      updatedAt: integration.updatedAt.toISOString(),
      lastSyncAt: integration.lastSyncAt?.toISOString() ?? null,
      lastSuccessfulSyncAt:
        integration.lastSuccessfulSyncAt?.toISOString() ?? null,
      lastSyncError: integration.lastSyncError
        ? redactSecrets(integration.lastSyncError).slice(0, 500)
        : null,
      consecutiveFailures: integration.consecutiveFailures,
      recordsProcessed: integration.recordsProcessed,
      recordsFailed: integration.recordsFailed,
      linkedRecords,
      expectedSyncIntervalMinutes: getProviderSyncIntervalMinutes(
        integration.providerKey,
      ),
    },
    organization: {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
    },
    credential: credential
      ? {
          hint: credential.hint,
          expiresAt: credential.expiresAt?.toISOString() ?? null,
          revokedAt: credential.revokedAt?.toISOString() ?? null,
        }
      : null,
    config: pickSafeIntegrationConfig(parseJsonColumn(integration.config)),
    syncRuns: runs.map((run) => ({
      id: run.id,
      trigger: run.trigger,
      status: run.status,
      recordsSeen: run.recordsSeen,
      recordsCreated: run.recordsCreated,
      recordsUpdated: run.recordsUpdated,
      recordsFailed: run.recordsFailed,
      errorCode: run.errorCode,
      errorSummary: run.errorSummary
        ? redactSecrets(run.errorSummary).slice(0, 300)
        : null,
      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt?.toISOString() ?? null,
    })),
    events: events.map((event) => ({
      id: event.id,
      kind: event.kind,
      message: event.message,
      metadata: parseJsonColumn(event.metadata),
      createdAt: event.createdAt.toISOString(),
    })),
  };
}

/**
 * Read-only cross-organization integration list for TRUXERA internal staff.
 *
 * Same contract as getIntegrationDetailForStaff: callers must already be
 * authorized as TRUXERA staff (requireTruxeraStaff). No membership checks —
 * this is the intentional staff-wide view. Returns only non-secret summary
 * fields; no credential, config, token, or hash columns are selected.
 */
export async function listIntegrationsForStaff() {
  await connectDatabase();
  const [integrations, organizations] = await Promise.all([
    db.orm.public.Integration.orderBy((integration) =>
      integration.createdAt.desc(),
    ).all(),
    db.orm.public.Organization.all(),
  ]);
  const orgById = new Map(
    organizations.map((org) => [
      org.id,
      { id: org.id, name: org.name, slug: org.slug },
    ]),
  );
  return integrations.flatMap((row) => {
    const organization = orgById.get(row.organizationId);
    if (!organization) return [];
    return [
      {
        id: row.id,
        organization,
        providerKey: row.providerKey,
        displayName: row.displayName,
        type: row.type,
        status: row.status,
        health: computeIntegrationHealth({
          status: row.status as never,
          lastSuccessfulSyncAt: row.lastSuccessfulSyncAt,
          lastSyncError: row.lastSyncError,
          consecutiveFailures: row.consecutiveFailures,
        }),
        authKind: row.authKind,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
        lastSuccessfulSyncAt:
          row.lastSuccessfulSyncAt?.toISOString() ?? null,
        consecutiveFailures: row.consecutiveFailures,
        expectedSyncIntervalMinutes: getProviderSyncIntervalMinutes(
          row.providerKey,
        ),
      },
    ];
  });
}

export type WebhookIngestResult =
  | {
      ok: true;
      duplicate: boolean;
      status: string;
      signalsIngested?: {
        stored: number;
        duplicates: number;
        rejected: number;
      };
    }
  | { ok: false; status: number; error: string };

export async function ingestWebhookForIntegration(input: {
  integrationId: string;
  rawBody: unknown;
  headers: Record<string, string>;
}): Promise<WebhookIngestResult> {
  await connectDatabase();

  const integration = await db.orm.public.Integration.where({
    id: input.integrationId,
  }).first();
  if (!integration || integration.status === "DISCONNECTED") {
    return { ok: false, status: 404, error: "Unknown integration." };
  }

  const token = input.headers["x-truxera-webhook-token"] ?? "";
  const tokenHash = createHash("sha256").update(token).digest("hex");
  if (
    !integration.webhookTokenHash ||
    tokenHash !== integration.webhookTokenHash
  ) {
    return { ok: false, status: 401, error: "Invalid webhook token." };
  }

  const parsed = parseWebhookEnvelope({
    providerKey: integration.providerKey,
    body: input.rawBody,
  });
  if (!parsed.ok) {
    return { ok: false, status: 400, error: parsed.error };
  }
  const envelope = parsed.envelope;
  const payloadHash = webhookPayloadHash(envelope.payload);
  const serializedPayload = JSON.stringify(envelope.payload ?? null).slice(0, 65536);

  const existing = await db.orm.public.IntegrationWebhookEvent.where({
    organizationId: integration.organizationId,
    providerKey: integration.providerKey,
    externalEventId: envelope.externalEventId,
  }).first();

  if (existing) {
    return { ok: true, duplicate: true, status: existing.status };
  }

  const connector = getConnector(integration.providerKey);
  let eventStatus: import("@/src/integrations/types").WebhookStatus = "RECEIVED";
  let lastError: string | null = null;

  if (!connector?.parseWebhook) {
    eventStatus = "IGNORED";
    lastError = "No connector registered to process this event.";
  } else {
    try {
      const providerEnvelope = connector.parseWebhook({
        rawBody: input.rawBody,
        headers: input.headers,
        ctx: {
          organizationId: integration.organizationId,
          integrationId: integration.id,
          providerKey: integration.providerKey,
          config: parseJsonColumn(integration.config),
          credential: null,
        },
      });
      eventStatus = providerEnvelope ? "PROCESSED" : "IGNORED";
      if (!providerEnvelope) lastError = "Connector did not recognize the event.";
    } catch (error) {
      eventStatus = "FAILED";
      lastError = toSafeIntegrationError(error).message;
    }
  }

  await db.orm.public.IntegrationWebhookEvent.create({
    organizationId: integration.organizationId,
    integrationId: integration.id,
    providerKey: integration.providerKey,
    eventType: envelope.eventType,
    externalEventId: envelope.externalEventId,
    payload: serializedPayload,
    payloadHash,
    status: eventStatus as never,
    attempts: 1,
    lastError,
    processedAt: new Date(),
  });


  await recordIntegrationEvent(db, {
    organizationId: integration.organizationId,
    integrationId: integration.id,
    kind:
      eventStatus === "PROCESSED"
        ? "WEBHOOK_PROCESSED"
        : eventStatus === "FAILED"
          ? "WEBHOOK_FAILED"
          : "WEBHOOK_RECEIVED",
    message: `Webhook event "${envelope.eventType}" ${eventStatus.toLowerCase()}.`,
    metadata: {
      externalEventId: envelope.externalEventId,
      entityKind: envelope.entityKind,
      entityExternalId: envelope.entityExternalId,
    },
  });

  // Vendor-neutral signal ingest: a webhook payload may carry a `signals`
  // array of operational signal inputs. No provider-specific parsing — each
  // entry is validated by the shared signal schema before storage.
  let signalsIngested: { stored: number; duplicates: number; rejected: number } | null = null;
  const payloadRecord =
    typeof envelope.payload === "object" && envelope.payload !== null
      ? (envelope.payload as Record<string, unknown>)
      : null;
  const nestedPayload =
    payloadRecord &&
    typeof payloadRecord["payload"] === "object" &&
    payloadRecord["payload"] !== null
      ? (payloadRecord["payload"] as Record<string, unknown>)
      : null;
  const signalBatch = Array.isArray(payloadRecord?.["signals"])
    ? payloadRecord["signals"]
    : Array.isArray(nestedPayload?.["signals"])
      ? nestedPayload["signals"]
      : null;
  if (signalBatch) {
    const outcomes = await ingestOperationalSignals({
      organizationId: integration.organizationId,
      integrationId: integration.id,
      providerKey: integration.providerKey,
      signals: signalBatch,
    });
    signalsIngested = {
      stored: outcomes.filter((o) => o.status === "stored").length,
      duplicates: outcomes.filter((o) => o.status === "duplicate").length,
      rejected: outcomes.filter((o) => o.status === "rejected").length,
    };
    if (signalsIngested.stored > 0 || signalsIngested.rejected > 0) {
      await recordIntegrationEvent(db, {
        organizationId: integration.organizationId,
        integrationId: integration.id,
        kind: "WEBHOOK_PROCESSED",
        message: `Ingested ${signalsIngested.stored} operational signal(s) from webhook.`,
        metadata: { signalsIngested },
      });
    }
  }

  return {
    ok: true,
    duplicate: false,
    status: eventStatus,
    ...(signalsIngested ? { signalsIngested } : {}),
  } as WebhookIngestResult;
}

export { listConnectors, type ConnectorDescriptor };
