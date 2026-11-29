import { connection } from "next/server";
import { getPaddleClient } from "@/src/billing/paddle/client";

export async function GET() {
  await connection();
  const paddle = getPaddleClient();
  if (!paddle) {
    return Response.json({ error: "paddle not configured" }, { status: 500 });
  }

  try {
    const session = await paddle.customerPortalSessions.create(
      "ctm_01m8kkf0ht7806r2wsg343sfjg",
      ["sub_01m8kkfzvn05gpgv0xsfymxq5k"],
    );
    return Response.json({
      ok: true,
      sessionId: session.id,
      subscriptionEntries: session.urls.subscriptions.map((s) => ({
        id: s.id,
        cancelHasToken: s.cancelSubscription.includes("token="),
        updateHasToken: s.updateSubscriptionPaymentMethod.includes("token="),
        viewHasToken: s.viewSubscription.includes("token="),
      })),
      generalOverviewHasToken: session.urls.general.overview.includes("token="),
    });
  } catch (error) {
    const e = error as { name?: string; message?: string; statusCode?: number };
    return Response.json({
      ok: false,
      errorName: e?.name ?? "unknown",
      errorMessage: e?.message ?? String(error),
      statusCode: e?.statusCode ?? null,
    });
  }
}
