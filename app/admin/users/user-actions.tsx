"use client";

import { useState, useTransition } from "react";
import { setUserStatusAction, type AdminActionResult } from "@/app/admin/admin-actions";
import type { AdminUserStatus } from "@/src/admin/policy";

const ACTION_LABELS: Record<string, string> = {
  SUSPEND: "Suspend",
  UNSUSPEND: "Unsuspend",
  BLOCK: "Block",
  UNBLOCK: "Unblock",
  REMOVE: "Remove",
};

const NEXT_ACTIONS: Record<AdminUserStatus, string[]> = {
  ACTIVE: ["SUSPEND", "BLOCK", "REMOVE"],
  SUSPENDED: ["UNSUSPEND", "BLOCK", "REMOVE"],
  BLOCKED: ["UNBLOCK", "REMOVE"],
  REMOVED: [],
};

const CONFIRM_TEXT: Record<string, string> = {
  SUSPEND: "Suspend this user? They will be restricted until unsuspended.",
  BLOCK: "Block this user? They will be denied access until unblocked.",
  REMOVE: "REMOVE this user? This is destructive — the account is deactivated and cannot be restored from this surface.",
  UNSUSPEND: "Unsuspend this user?",
  UNBLOCK: "Unblock this user?",
};

export function UserStatusActions({
  userId,
  status,
}: {
  userId: string;
  status: AdminUserStatus;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const actions = NEXT_ACTIONS[status] ?? [];
  if (actions.length === 0) return null;

  function run(action: string) {
    if (!window.confirm(CONFIRM_TEXT[action] ?? "Continue?")) return;
    setError(null);
    startTransition(async () => {
      const result: AdminActionResult = await setUserStatusAction({ userId, action });
      if (!result.ok) setError(result.error ?? "Action failed.");
    });
  }

  return (
    <span className="flex items-center gap-1.5">
      {actions.map((action) => (
        <button
          key={action}
          type="button"
          disabled={pending}
          onClick={() => run(action)}
          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${
            action === "REMOVE" || action === "BLOCK" || action === "SUSPEND"
              ? "border-rose-300 text-rose-700 hover:bg-rose-50"
              : "border-slate-300 text-slate-700 hover:bg-slate-100"
          }`}
        >
          {ACTION_LABELS[action]}
        </button>
      ))}
      {error && <span className="text-xs text-rose-700">{error}</span>}
    </span>
  );
}
