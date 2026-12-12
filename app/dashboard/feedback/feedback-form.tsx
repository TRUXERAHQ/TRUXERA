"use client";

import { useActionState, useRef, useState } from "react";
import { submitFeedbackAction } from "./actions";
import {
  buttonPrimaryClass,
  buttonSecondaryClass,
  inputClass,
  labelClass,
} from "../ui";

const types = [
  { value: "PRODUCT_SUGGESTION", label: "Product suggestion" },
  { value: "FEATURE_REQUEST", label: "Feature request" },
  { value: "UX_UI_FEEDBACK", label: "UX / UI feedback" },
  { value: "GENERAL_FEEDBACK", label: "General feedback" },
] as const;

const ratings = [
  { value: "1", label: "1", hint: "Poor" },
  { value: "2", label: "2", hint: "Fair" },
  { value: "3", label: "3", hint: "Good" },
  { value: "4", label: "4", hint: "Very good" },
  { value: "5", label: "5", hint: "Excellent" },
] as const;

export default function FeedbackForm({
  organizationId,
}: {
  organizationId: string;
}) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState("");
  const [preview, setPreview] = useState(0);
  const [state, action, pending] = useActionState(submitFeedbackAction, {});
  const formRef = useRef<HTMLFormElement>(null);

  const activeRating = preview || Number(rating) || 0;

  function cancel() {
    formRef.current?.reset();
    setRating("");
    setPreview(0);
    setOpen(false);
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonPrimaryClass}>
        Share feedback
      </button>
    );
  }

  return (
    <form ref={formRef} action={action} className="mx-auto w-full max-w-3xl space-y-5">
      <input type="hidden" name="organizationId" value={organizationId} />

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="feedback-type" className={labelClass}>
            Feedback type <span aria-hidden="true">*</span>
          </label>
          <select
            id="feedback-type"
            name="type"
            required
            defaultValue=""
            className={inputClass}
          >
            <option value="" disabled>
              Select a type
            </option>
            {types.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="feedback-subject" className={labelClass}>
            Subject <span aria-hidden="true">*</span>
          </label>
          <input
            id="feedback-subject"
            name="subject"
            required
            maxLength={200}
            placeholder="Short summary of your feedback"
            className={inputClass}
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="feedback-message" className={labelClass}>
            Your feedback <span aria-hidden="true">*</span>
          </label>
          <textarea
            id="feedback-message"
            name="message"
            required
            rows={6}
            maxLength={5000}
            placeholder="Describe what you would like improved or added."
            className={inputClass}
          />
          <p className="mt-1 text-xs text-slate-500">
            Tell us what you would like improved, changed, or added to
            TRUXERA.
          </p>
        </div>
        <div className="sm:col-span-2">
          <fieldset>
            <legend className={labelClass}>
              Experience rating{" "}
              <span className="normal-case">(optional)</span>
            </legend>
            <p className="mt-1 text-xs text-slate-500">
              Optionally rate your overall experience with TRUXERA from 1
              (poor) to 5 (excellent).
            </p>
            <div
              className="mt-3 flex items-center gap-1"
              onMouseLeave={() => setPreview(0)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                  setPreview(0);
                }
              }}
            >
              {ratings.map((item) => {
                const index = Number(item.value);
                const filled = index <= activeRating;
                return (
                  <label
                    key={item.value}
                    onMouseEnter={() => setPreview(index)}
                    onFocus={() => setPreview(index)}
                    className="cursor-pointer rounded-md p-1 transition-transform hover:scale-110"
                  >
                    <input
                      type="radio"
                      name="rating"
                      value={item.value}
                      checked={rating === item.value}
                      onChange={() => setRating(item.value)}
                      aria-label={`Rate ${index} out of 5 — ${item.hint}`}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`text-3xl leading-none transition-colors ${
                        filled
                          ? "text-[var(--primary)]"
                          : "text-slate-300"
                      }`}
                    >
                      {filled ? "★" : "☆"}
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-500" aria-live="polite">
              {activeRating > 0
                ? `${activeRating} out of 5 — ${ratings[activeRating - 1].hint}`
                : "Select a rating from 1 (poor) to 5 (excellent), or leave unselected."}
            </p>
          </fieldset>
        </div>
      </div>

      {state.error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {state.error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5">
        <button
          type="submit"
          disabled={pending}
          className={`${buttonPrimaryClass} disabled:cursor-wait disabled:opacity-60`}
        >
          {pending ? "Submitting..." : "Submit feedback"}
        </button>
        <button
          type="button"
          onClick={cancel}
          disabled={pending}
          className={buttonSecondaryClass}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
