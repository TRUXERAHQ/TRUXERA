import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/src/trucks/truck-policy";
import { requireTruxeraStaff } from "@/src/auth/require-truxera-staff";
import { getSupportRequestForStaff } from "@/src/prisma/admin-data";
import { setSupportStatusAction } from "@/app/admin/admin-actions";
import { AdminStatusButtons } from "@/app/admin/admin-status-buttons";
import { SupportReplyForm } from "./reply-form";
import { Badge, Panel } from "@/app/dashboard/ui";
import type { BadgeTone } from "@/app/dashboard/ui";

type Props = { params: Promise<{ requestId: string }> };

function fmt(value: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

function tone(s: string): BadgeTone {
  if (s === "RESOLVED" || s === "CLOSED") return "success";
  if (s === "IN_PROGRESS" || s === "WAITING_FOR_CUSTOMER") return "warning";
  return "info";
}

export default function AdminSupportDetailPage({ params }: Props) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Loading…</main>}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Props) {
  await requireTruxeraStaff();
  const { requestId } = await params;
  if (!isUuid(requestId)) notFound();
  const request = await getSupportRequestForStaff(requestId);
  if (!request) notFound();

  const nextStatuses = ["OPEN", "IN_PROGRESS", "WAITING_FOR_CUSTOMER", "RESOLVED", "CLOSED"]
    .filter((s) => s !== request.status);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header>
          <Link href="/admin/support" className="text-sm font-medium text-indigo-700 hover:underline">
            ← Support inbox
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={tone(request.status)}>{request.status.toLowerCase().replaceAll("_", " ")}</Badge>
            <Badge tone="neutral">{request.priority.toLowerCase()}</Badge>
            <Badge tone="neutral">{request.category.toLowerCase().replaceAll("_", " ")}</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">{request.subject}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {request.organizationName} · {request.requesterName} ({request.requesterEmail}) · {request.reference} · opened {fmt(request.createdAt)}
          </p>
        </header>

        <Panel title="Conversation">
          <ul className="space-y-4">
            <li className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {request.requesterName} · customer · {fmt(request.createdAt)}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{request.description}</p>
            </li>
            {request.messages.map((m) => (
              <li
                key={m.id}
                className={`rounded-lg border p-4 ${
                  m.authorKind === "SUPPORT"
                    ? "border-indigo-200 bg-indigo-50/60"
                    : "border-slate-200 bg-white"
                }`}
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {m.authorName} · {m.authorKind === "SUPPORT" ? "TRUXERA staff" : "customer"} · {fmt(m.createdAt)}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{m.body}</p>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Reply as staff">
          <SupportReplyForm requestId={request.id} statuses={nextStatuses} currentStatus={request.status} />
        </Panel>

        <Panel title="Status">
          <AdminStatusButtons
            actions={nextStatuses.map((s) => ({
              key: s,
              label: `Mark ${s.toLowerCase().replaceAll("_", " ")}`,
              run: setSupportStatusAction.bind(null, {
                requestId: request.id,
                status: s,
              }),
            }))}
          />
          <p className="mt-3 text-xs text-slate-500">
            Status changes are recorded in the staff audit trail. Customer notification email is not yet implemented — replies are visible to staff only until notification delivery exists.
          </p>
        </Panel>
      </div>
    </main>
  );
}
