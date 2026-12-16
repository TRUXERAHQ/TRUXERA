"use client";

import { useActionState } from "react";
import { updateDeliveryDriveTimeAction } from "./actions";
import { buttonSecondaryClass, inputClass, labelClass } from "../ui";

type Props = {
  organizationId: string;
  deliveryId: string;
  loadId: string;
  currentMinutes: number | null;
};

export default function DriveTimeForm({
  organizationId,
  deliveryId,
  loadId,
  currentMinutes,
}: Props) {
  const [state, action, pending] = useActionState(
    updateDeliveryDriveTimeAction,
    {},
  );

  return (
    <form action={action} className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="deliveryId" value={deliveryId} />
      <input type="hidden" name="loadId" value={loadId} />
      <label
        className={labelClass}
        htmlFor={`drive-minutes-${deliveryId}`}
      >
        Required driving time (minutes)
      </label>
      <input
        id={`drive-minutes-${deliveryId}`}
        name="requiredDriveMinutes"
        type="number"
        min="0"
        max="10080"
        step="1"
        inputMode="numeric"
        defaultValue={currentMinutes ?? ""}
        placeholder="Not set"
        className={inputClass}
      />
      <p className="text-xs text-slate-500">
        Expected driving time from the current/dispatch position to this stop.
        Leave blank to clear. TRUXERA does not calculate this value.
      </p>
      {state.error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className={`${buttonSecondaryClass} disabled:opacity-60`}
      >
        {pending ? "Saving..." : "Save driving time"}
      </button>
    </form>
  );
}
