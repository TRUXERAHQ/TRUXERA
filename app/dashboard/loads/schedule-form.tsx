"use client";

import { useActionState } from "react";
import { updateDeliveryScheduleAction } from "./actions";
import { buttonSecondaryClass, inputClass, labelClass } from "../ui";

type Props = {
  organizationId: string;
  deliveryId: string;
  loadId: string;
  timezone: string;
  eta: Date | null;
  deliveryWindowStart: Date | null;
  deliveryWindowEnd: Date | null;
};

function toDateTimeLocalValue(date: Date | null, timeZone: string) {
  if (!date) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export default function ScheduleForm({
  organizationId,
  deliveryId,
  loadId,
  timezone,
  eta,
  deliveryWindowStart,
  deliveryWindowEnd,
}: Props) {
  const [state, action, pending] = useActionState(
    updateDeliveryScheduleAction,
    {},
  );

  return (
    <form action={action} className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="deliveryId" value={deliveryId} />
      <input type="hidden" name="loadId" value={loadId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label
            className={labelClass}
            htmlFor={`window-start-${deliveryId}`}
          >
            Delivery window start
          </label>
          <input
            id={`window-start-${deliveryId}`}
            name="deliveryWindowStart"
            type="datetime-local"
            defaultValue={toDateTimeLocalValue(deliveryWindowStart, timezone)}
            className={inputClass}
          />
        </div>
        <div>
          <label
            className={labelClass}
            htmlFor={`window-end-${deliveryId}`}
          >
            Delivery window end
          </label>
          <input
            id={`window-end-${deliveryId}`}
            name="deliveryWindowEnd"
            type="datetime-local"
            defaultValue={toDateTimeLocalValue(deliveryWindowEnd, timezone)}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor={`eta-${deliveryId}`}>
            ETA
          </label>
          <input
            id={`eta-${deliveryId}`}
            name="eta"
            type="datetime-local"
            defaultValue={toDateTimeLocalValue(eta, timezone)}
            className={inputClass}
          />
        </div>
      </div>
      <p className="text-xs text-slate-500">
        Optional planned schedule for this stop. Leave a field blank to clear
        it. Window end must not be before window start. These values feed the
        deterministic delivery-risk assessment.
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
        {pending ? "Saving..." : "Save schedule"}
      </button>
    </form>
  );
}
