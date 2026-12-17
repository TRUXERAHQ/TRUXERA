"use client";

import { useActionState } from "react";
import { updateLoadVehicleTypeAction } from "./actions";
import {
  formatTruckVehicleType,
  truckVehicleTypes,
} from "@/src/trucks/truck-type";
import { buttonSecondaryClass, inputClass, labelClass } from "../ui";

const requiredVehicleTypeOptions = truckVehicleTypes.filter(
  (type) => type !== "UNKNOWN",
);

type Props = {
  organizationId: string;
  loadId: string;
  currentVehicleType: string | null;
};

export default function VehicleTypeForm({
  organizationId,
  loadId,
  currentVehicleType,
}: Props) {
  const [state, action, pending] = useActionState(
    updateLoadVehicleTypeAction,
    {},
  );

  return (
    <form
      action={action}
      className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="loadId" value={loadId} />
      <label htmlFor={`vehicle-type-${loadId}`} className={labelClass}>
        Required vehicle type
      </label>
      <select
        id={`vehicle-type-${loadId}`}
        name="requiredVehicleType"
        defaultValue={currentVehicleType ?? ""}
        className={inputClass}
      >
        <option value="">No requirement</option>
        {requiredVehicleTypeOptions.map((type) => (
          <option key={type} value={type}>
            {formatTruckVehicleType(type)}
          </option>
        ))}
      </select>
      <p className="text-xs text-slate-500">
        Used to evaluate whether the assigned vehicle is suitable for this
        load. Leave on &quot;No requirement&quot; to clear. TRUXERA does not
        infer this value.
      </p>
      {state.error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className={`${buttonSecondaryClass} disabled:opacity-60`}
      >
        {pending ? "Saving..." : "Save vehicle type"}
      </button>
    </form>
  );
}
