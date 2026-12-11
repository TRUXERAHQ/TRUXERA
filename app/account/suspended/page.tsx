import { Suspense } from "react";
import { auth } from "@/auth";
import { signOutUser } from "@/app/auth-actions";

const STATUS_COPY: Record<string, { title: string; body: string }> = {
  SUSPENDED: {
    title: "Your account is suspended",
    body: "Access to TRUXERA is temporarily restricted. If you believe this is a mistake, please contact support.",
  },
  BLOCKED: {
    title: "Your account has been blocked",
    body: "Access to TRUXERA has been disabled for this account. If you believe this is a mistake, please contact support.",
  },
  REMOVED: {
    title: "This account has been removed",
    body: "This TRUXERA account is no longer active. If you believe this is a mistake, please contact support.",
  },
};

export default function AccountSuspendedPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
            Loading…
          </div>
        </main>
      }
    >
      <Content />
    </Suspense>
  );
}

async function Content() {
  const session = await auth();
  const status = session?.user?.status ?? "SUSPENDED";
  const copy = STATUS_COPY[status] ?? STATUS_COPY.SUSPENDED;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold tracking-tight">{copy.title}</h1>
        <p className="mt-3 text-sm text-slate-600">{copy.body}</p>
        <form action={signOutUser} className="mt-6">
          <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
