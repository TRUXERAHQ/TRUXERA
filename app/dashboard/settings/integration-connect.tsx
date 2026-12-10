"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  connectIntegrationTokenAction,
  disconnectIntegrationAction,
  syncIntegrationNowAction,
} from "./integration-actions";
import {
  buttonDangerClass,
  buttonPrimaryClass,
  buttonSecondaryClass,
  inputClass,
  labelClass,
} from "../ui";

type PanelIntegration = {
  id: string;
  status: string;
  lastSyncError: string | null;
};

type Props = {
  organizationId: string;
  providerKey: string;
  displayName: string;
  tokenHelp: string;
  integration: PanelIntegration | null;
};

const CONNECTABLE_STATUSES = ["DISCONNECTED", "ERROR", "CONNECTING"];
const ACTIVE_STATUSES = ["CONNECTED", "SYNCING", "DEGRADED"];

export default function IntegrationConnectPanel({
  organizationId,
  providerKey,
  displayName,
  tokenHelp,
  integration,
}: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [mode, setMode] = useState<"idle" | "connect" | "disconnect">("idle");
  const [apiToken, setApiToken] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [mcleodEnvironment, setMcLeodEnvironment] = useState<
    "sandbox" | "production"
  >("sandbox");
  const [mcleodTenantId, setMcLeodTenantId] = useState("2");
  const [message, setMessage] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const needsCredentials =
    !integration || CONNECTABLE_STATUSES.includes(integration.status);
  const isActive = integration !== null && ACTIVE_STATUSES.includes(integration.status);

  const run = async (task: () => Promise<void>) => {
    setPending(true);
    setMessage(null);
    try {
      await task();
    } finally {
      setPending(false);
      router.refresh();
    }
  };

  const handleConnect = () =>
    run(async () => {
      const result = await connectIntegrationTokenAction({
        organizationId,
        providerKey,
        apiToken,
        apiKey,
        ...(providerKey === "mcleod-track-and-trace"
          ? {
              environment: mcleodEnvironment,
              tenantId: mcleodTenantId,
            }
          : {}),
      });
      setApiToken("");
      setApiKey("");
      if (!result.ok) {
        setMessage({
          tone: "error",
          text: result.error ?? "The connection could not be established.",
        });
        return;
      }
      const status = result.integration?.status;
      if (status === "CONNECTED" || status === "DEGRADED") {
        const sync = result.sync;
        const syncText = sync
          ? ` Initial sync ${sync.status.toLowerCase()}: ${sync.recordsSeen} record${sync.recordsSeen === 1 ? "" : "s"} seen${sync.recordsFailed > 0 ? `, ${sync.recordsFailed} failed` : ""}.`
          : "";
        setMessage({
          tone: sync && sync.status === "FAILED" ? "error" : "success",
          text: `${displayName} connected.${syncText}`,
        });
      } else {
        setMessage({
          tone: "error",
          text: `${displayName} could not be verified: ${
            result.verifyDetail ??
            result.integration?.lastSyncError ??
            "the connection check failed."
          }`,
        });
      }
      setMode("idle");
    });

  const handleDisconnect = () =>
    run(async () => {
      const result = await disconnectIntegrationAction({
        organizationId,
        integrationId: integration?.id,
      });
      if (!result.ok) {
        setMessage({
          tone: "error",
          text: result.error ?? "The integration could not be disconnected.",
        });
        return;
      }
      setMessage({
        tone: "success",
        text: `${displayName} disconnected. Stored credentials were revoked.`,
      });
      setMode("idle");
    });

  const handleSyncNow = () =>
    run(async () => {
      const result = await syncIntegrationNowAction({
        organizationId,
        integrationId: integration?.id,
      });
      if (!result.ok) {
        setMessage({
          tone: "error",
          text: result.error ?? "The sync could not be started.",
        });
        return;
      }
      const sync = result.sync;
      setMessage({
        tone: sync && sync.status !== "SUCCEEDED" ? "error" : "success",
        text: sync
          ? `Sync ${sync.status.toLowerCase()}: ${sync.recordsSeen} record${sync.recordsSeen === 1 ? "" : "s"} seen${sync.recordsFailed > 0 ? `, ${sync.recordsFailed} failed` : ""}.`
          : "Sync finished.",
      });
    });

  if (!needsCredentials && !isActive) return null;

  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      {message && (
        <p
          className={`mb-3 text-xs leading-5 ${
            message.tone === "success" ? "text-emerald-700" : "text-rose-700"
          }`}
        >
          {message.text}
        </p>
      )}

      {isActive && mode === "idle" && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={pending}
            className={buttonSecondaryClass}
          >
            {pending ? "Working…" : "Sync now"}
          </button>
          <button
            type="button"
            onClick={() => setMode("disconnect")}
            disabled={pending}
            className={buttonSecondaryClass}
          >
            Disconnect
          </button>
        </div>
      )}

      {isActive && mode === "disconnect" && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDisconnect}
            disabled={pending}
            className={buttonDangerClass}
          >
            {pending ? "Disconnecting…" : "Confirm disconnect"}
          </button>
          <button
            type="button"
            onClick={() => setMode("idle")}
            disabled={pending}
            className={buttonSecondaryClass}
          >
            Cancel
          </button>
          <span className="text-xs text-slate-500">
            This revokes the stored credential for this workspace.
          </span>
        </div>
      )}

      {needsCredentials && mode === "idle" && (
        <button
          type="button"
          onClick={() => setMode("connect")}
          disabled={pending}
          className={buttonPrimaryClass}
        >
          {integration
            ? `Reconnect ${displayName}`
            : `Connect ${displayName}`}
        </button>
      )}

      {needsCredentials && mode === "connect" && (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending && apiToken.trim()) void handleConnect();
          }}
        >
          <div>
            <label htmlFor={`${providerKey}-api-token`} className={labelClass}>
              API token
            </label>
            <input
              id={`${providerKey}-api-token`}
              type="password"
              autoComplete="off"
              value={apiToken}
              onChange={(event) => setApiToken(event.target.value)}
              className={inputClass}
              placeholder="Paste your provider API token"
              required
            />
          </div>
          <div>
            <label htmlFor={`${providerKey}-api-key`} className={labelClass}>
              API key{" "}
              <span className="font-normal text-slate-500">
                (only if your provider issued a separate key)
              </span>
            </label>
            <input
              id={`${providerKey}-api-key`}
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              className={inputClass}
              placeholder="Optional"
            />
          </div>
          {providerKey === "mcleod-track-and-trace" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={`${providerKey}-environment`}
                  className={labelClass}
                >
                  Environment
                </label>
                <select
                  id={`${providerKey}-environment`}
                  value={mcleodEnvironment}
                  onChange={(event) =>
                    setMcLeodEnvironment(
                      event.target.value as "sandbox" | "production",
                    )
                  }
                  className={inputClass}
                >
                  <option value="sandbox">Sandbox (demo data)</option>
                  <option value="production">Production</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${providerKey}-tenant-id`}
                  className={labelClass}
                >
                  Tenant ID
                  {mcleodEnvironment === "production" && (
                    <span className="text-rose-600"> *</span>
                  )}
                </label>
                <input
                  id={`${providerKey}-tenant-id`}
                  type="text"
                  autoComplete="off"
                  value={mcleodTenantId}
                  onChange={(event) => setMcLeodTenantId(event.target.value)}
                  className={inputClass}
                  placeholder={
                    mcleodEnvironment === "production"
                      ? "Your McLeod tenant ID"
                      : "2"
                  }
                  required={mcleodEnvironment === "production"}
                />
              </div>
            </div>
          )}
          <p className="text-xs leading-5 text-slate-500">{tokenHelp}</p>
          <p className="text-xs leading-5 text-slate-500">
            The token is verified against {displayName}, stored encrypted, and
            never shown again. Disconnecting revokes it.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={pending || !apiToken.trim()}
              className={buttonPrimaryClass}
            >
              {pending ? "Verifying…" : "Verify & connect"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("idle");
                setApiToken("");
                setApiKey("");
              }}
              disabled={pending}
              className={buttonSecondaryClass}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
