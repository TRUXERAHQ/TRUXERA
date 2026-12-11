"use client";

import { useState, useTransition } from "react";
import type { AdminActionResult } from "./admin-actions";

export function AdminStatusButtons({
  actions,
}: {
  actions: {
    key: string;
    label: string;
    run: () => Promise<AdminActionResult>;
  }[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {actions.map((a) => (
        <button
          key={a.key}
          type="button"
          disabled={pending}
          onClick={() => {
            setError(null);
            startTransition(async () => {
              const result = await a.run();
              if (!result.ok) setError(result.error ?? "Action failed.");
            });
          }}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          {a.label}
        </button>
      ))}
      {error && <span className="text-sm text-rose-700">{error}</span>}
    </span>
  );
}
