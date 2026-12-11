import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/src/trucks/truck-policy";
import { requireTruxeraStaff } from "@/src/auth/require-truxera-staff";
import { getFeedbackForStaff } from "@/src/prisma/admin-data";
import { setFeedbackStatusAction } from "@/app/admin/admin-actions";
import { AdminStatusButtons } from "@/app/admin/admin-status-buttons";
import { FeedbackResponseForm } from "./response-form";
import { Badge, Panel } from "@/app/dashboard/ui";
import type { BadgeTone } from "@/app/dashboard/ui";

type Props = { params: Promise<{ feedbackId: string }> };

function fmt(value: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

function tone(s: string): BadgeTone {
  if (s === "RESPONDED") return "success";
  if (s === "ARCHIVED") return "neutral";
  return "info";
}

export default function AdminFeedbackDetailPage({ params }: Props) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Loading…</main>}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Props) {
  await requireTruxeraStaff();
  const { feedbackId } = await params;
  if (!isUuid(feedbackId)) notFound();
  const feedback = await getFeedbackForStaff(feedbackId);
  if (!feedback) notFound();

  const nextStatuses = ["NEW", "RESPONDED", "ARCHIVED"].filter((s) => s !== feedback.status);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header>
          <Link href="/admin/feedback" className="text-sm font-medium text-indigo-700 hover:underline">← Feedback inbox</Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={tone(feedback.status)}>{feedback.status.toLowerCase()}</Badge>
            <Badge tone="neutral">{feedback.type.toLowerCase().replaceAll("_", " ")}</Badge>
            {feedback.rating !== null && <Badge tone="neutral">★ {feedback.rating}/5</Badge>}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">{feedback.subject}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {feedback.organizationName} · {feedback.userName} ({feedback.userEmail}) · {fmt(feedback.createdAt)}
          </p>
        </header>

        <Panel title="Original feedback">
          <p className="whitespace-pre-wrap text-sm text-slate-800">{feedback.message}</p>
        </Panel>

        {feedback.response && (
          <Panel title={`Staff response${feedback.responderName ? ` — ${feedback.responderName}` : ""}${feedback.respondedAt ? ` · ${fmt(feedback.respondedAt)}` : ""}`}>
            <p className="whitespace-pre-wrap text-sm text-slate-800">{feedback.response}</p>
          </Panel>
        )}

        <Panel title="Respond">
          <FeedbackResponseForm feedbackId={feedback.id} />
        </Panel>

        <Panel title="Status">
          <AdminStatusButtons
            actions={nextStatuses.map((s) => ({
              key: s,
              label: `Mark ${s.toLowerCase()}`,
              run: setFeedbackStatusAction.bind(null, {
                feedbackId: feedback.id,
                status: s,
              }),
            }))}
          />
          <p className="mt-3 text-xs text-slate-500">
            Responses are stored on the feedback record and never overwrite the original submission. No customer email is sent — notification delivery is not yet implemented.
          </p>
        </Panel>
      </div>
    </main>
  );
}
