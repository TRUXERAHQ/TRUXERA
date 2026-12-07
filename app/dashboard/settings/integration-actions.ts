"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isUuid } from "@/src/trucks/truck-policy";
import {
  connectIntegrationWithApiToken,
  disconnectIntegration,
  listSyncRunsForIntegration,
  runSyncForIntegration,
} from "@/src/prisma/integration-data";
import { buildConnectConfig } from "./integration-config";

export type IntegrationConnectResult = {
  ok: boolean;
  error?: string;
  integration?: {
    id: string;
    status: string;
    lastSyncError: string | null;
    lastSyncAt: string | null;
    lastSuccessfulSyncAt: string | null;
    recordsProcessed: number;
    recordsFailed: number;
    linkedRecords: number;
    health: string;
  };
  sync?: {
    runId: string;
    status: string;
    recordsSeen: number;
    recordsCreated: number;
    recordsUpdated: number;
    recordsFailed: number;
  } | null;
  verifyDetail?: string | null;
};

export type IntegrationActionResult = {
  ok: boolean;
  error?: string;
  sync?: {
    runId: string;
    status: string;
    recordsSeen: number;
    recordsCreated: number;
    recordsUpdated: number;
    recordsFailed: number;
  };
};

function asTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Connects (or re-verifies) a provider integration with a customer-supplied
 * API token. The token is passed to the server-side credential vault only;
 * it is never logged, persisted in plaintext, or returned to the client.
 */
export async function connectIntegrationTokenAction(input: {
  organizationId: unknown;
  providerKey: unknown;
  apiToken: unknown;
  apiKey?: unknown;
  environment?: unknown;
  tenantId?: unknown;
}): Promise<IntegrationConnectResult> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const organizationId = asTrimmedString(input.organizationId);
  const providerKey = asTrimmedString(input.providerKey);
  const apiToken = asTrimmedString(input.apiToken);
  const apiKey = asTrimmedString(input.apiKey);

  if (!isUuid(organizationId)) {
    return { ok: false, error: "The selected organization could not be found." };
  }
  if (!providerKey) {
    return { ok: false, error: "The provider could not be found." };
  }
  if (!apiToken) {
    return { ok: false, error: "Enter the provider API token." };
  }

  const connectConfig = buildConnectConfig(providerKey, {
    environment: input.environment,
    tenantId: input.tenantId,
  });
  if (!connectConfig.ok) return { ok: false, error: connectConfig.error };

  const result = await connectIntegrationWithApiToken(
    session.user.id,
    organizationId,
    {
      providerKey,
      config: connectConfig.config,
      credential: {
        authKind: "API_KEY_BEARER",
        apiKey: apiKey || apiToken,
        accessToken: apiToken,
      },
    },
  );

  if (!result.ok) return { ok: false, error: result.error };
  return {
    ok: true,
    integration: result.value.integration,
    sync: result.value.sync,
    verifyDetail: result.value.verifyDetail,
  };
}

export async function disconnectIntegrationAction(input: {
  organizationId: unknown;
  integrationId: unknown;
}): Promise<IntegrationActionResult> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const organizationId = asTrimmedString(input.organizationId);
  const integrationId = asTrimmedString(input.integrationId);
  if (!isUuid(organizationId) || !isUuid(integrationId)) {
    return { ok: false, error: "The selected integration could not be found." };
  }

  const result = await disconnectIntegration(
    session.user.id,
    organizationId,
    integrationId,
  );
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true };
}

export async function syncIntegrationNowAction(input: {
  organizationId: unknown;
  integrationId: unknown;
}): Promise<IntegrationActionResult> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const organizationId = asTrimmedString(input.organizationId);
  const integrationId = asTrimmedString(input.integrationId);
  if (!isUuid(organizationId) || !isUuid(integrationId)) {
    return { ok: false, error: "The selected integration could not be found." };
  }

  const runs = await listSyncRunsForIntegration(
    session.user.id,
    organizationId,
    integrationId,
    5,
  );
  if (runs.some((run) => run.status === "RUNNING")) {
    return {
      ok: false,
      error: "A sync is already in progress for this integration.",
    };
  }

  const result = await runSyncForIntegration(
    session.user.id,
    organizationId,
    integrationId,
    "MANUAL",
  );
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, sync: result.value };
}
