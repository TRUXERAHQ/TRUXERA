"use client";

import { useState, useTransition } from "react";
import { replyToSupportAction, type AdminActionResult } from "@/app/admin/admin-actions";

export function SupportReplyForm({
  requestId,
  statuses,
  currentStatus,
}: {
  requestId: string;
  statuses: string[];
  currentStatus: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("__keep__");

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = String(new FormData(form).get("body") ?? "");
    const next = String(new FormData(form).get("status") ?? "");
    setError(null);
    startTransition(async () => {
      const result: AdminActionResult = await replyToSupportAction({
        requestId,
        body,
        status: next === "__keep__" ? undefined : next,
      });
      if (result.ok) {
        form.reset();
      } else {
        setError(result.error ?? "Reply failed.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <textarea
        name="body"
        required
        rows={5}
        maxLength={10000}
        placeholder="Write a reply to the customer…"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Also set status to
          <select
            name="status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          >
            <option value="__keep__">Keep ({currentStatus.toLowerCase().replaceAll("_", " ")})</option>
            {statuses.map((s) => (
              <option key={s} value={s}>{s.toLowerCase().replaceAll("_", " ")}</option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--nav-active-text)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
        >
          {pending ? "Sending…" : "Send reply"}
        </button>
      </div>
      {error && <p className="text-sm text-rose-700">{error}</p>}
      <p className="text-xs text-slate-500">
        Replies are stored as staff messages in the conversation. No customer email is sent — notification delivery is not yet implemented.
      </p>
    </form>
  );
}
