"use client";

import { useState, useTransition } from "react";
import { respondToFeedbackAction, type AdminActionResult } from "@/app/admin/admin-actions";

export function FeedbackResponseForm({ feedbackId }: { feedbackId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const response = String(new FormData(form).get("response") ?? "");
    setError(null);
    startTransition(async () => {
      const result: AdminActionResult = await respondToFeedbackAction({ feedbackId, response });
      if (result.ok) form.reset();
      else setError(result.error ?? "Response failed.");
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <textarea
        name="response"
        required
        rows={4}
        maxLength={10000}
        placeholder="Write a response to the customer…"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--nav-active-text)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save response"}
      </button>
      {error && <p className="text-sm text-rose-700">{error}</p>}
      <p className="text-xs text-slate-500">A saved response marks the feedback RESPONDED and records the acting staff member.</p>
    </form>
  );
}
