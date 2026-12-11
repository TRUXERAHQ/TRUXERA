import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/src/trucks/truck-policy";
import { requireTruxeraStaff } from "@/src/auth/require-truxera-staff";
import { getUserForStaff } from "@/src/prisma/admin-data";
import { UserStatusActions } from "../user-actions";
import { Badge, Panel } from "@/app/dashboard/ui";
import type { BadgeTone } from "@/app/dashboard/ui";

type Props = { params: Promise<{ userId: string }> };

function fmt(value: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

function tone(s: string): BadgeTone {
  if (s === "ACTIVE") return "success";
  if (s === "SUSPENDED") return "warning";
  return "danger";
}

export default function AdminUserDetailPage({ params }: Props) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Loading…</main>}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Props) {
  await requireTruxeraStaff();
  const { userId } = await params;
  if (!isUuid(userId)) notFound();
  const user = await getUserForStaff(userId);
  if (!user) notFound();

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <Link href="/admin/users" className="text-sm font-medium text-indigo-700 hover:underline">← Users</Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={tone(user.status)}>{user.status.toLowerCase()}</Badge>
            <UserStatusActions userId={user.id} status={user.status} />
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">{user.name}</h1>
          <p className="mt-1 text-sm text-slate-600">{user.email} · joined {fmt(user.createdAt)}</p>
        </header>

        <Panel title="Organizations">
          {user.organizations.length === 0 ? (
            <p className="text-sm text-slate-500">No organization memberships.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {user.organizations.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-medium text-slate-800">{o.name}</span>
                  <span className="text-slate-500">{o.role.toLowerCase()} · since {fmt(o.joinedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Support history">
          {user.supportRequests.length === 0 ? (
            <p className="text-sm text-slate-500">No support requests.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {user.supportRequests.map((r) => (
                <li key={r.id} className="flex items-center justify-between py-2 text-sm">
                  <Link href={`/admin/support/${r.id}`} className="font-medium text-indigo-700 hover:underline">{r.subject}</Link>
                  <span className="text-slate-500">{r.status.toLowerCase().replaceAll("_", " ")} · {fmt(r.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Feedback history">
          {user.feedback.length === 0 ? (
            <p className="text-sm text-slate-500">No feedback submissions.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {user.feedback.map((f) => (
                <li key={f.id} className="flex items-center justify-between py-2 text-sm">
                  <Link href={`/admin/feedback/${f.id}`} className="font-medium text-indigo-700 hover:underline">{f.subject}</Link>
                  <span className="text-slate-500">{f.type.toLowerCase().replaceAll("_", " ")} · {f.status.toLowerCase()} · {fmt(f.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </main>
  );
}
