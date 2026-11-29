import { connection } from "next/server";
import { getPaddleClient } from "@/src/billing/paddle/client";
import { getPaddleSubscriptionManagement } from "@/src/billing/paddle/subscription";

export async function GET() {
  await connection();
  const paddle = getPaddleClient();
  if (!paddle) {
    return Response.json({ error: "paddle not configured" }, { status: 500 });
  }

  // Read-only diagnostic: portal session URL shape only.
  // URL values are bearer tokens — only token presence is reported.
  const urls = await getPaddleSubscriptionManagement(
    paddle,
    "ctm_01m8kkf0ht7806r2wsg343sfjg",
    "sub_01m8kkfzvn05gpgv0xsfymxq5k",
  );

  if (!urls) {
    return Response.json({ managementUrls: null });
  }
  return Response.json({
    managementUrls: {
      updatePaymentMethod: urls.updatePaymentMethod
        ? { hasToken: urls.updatePaymentMethod.includes("token=") }
        : null,
      cancel: urls.cancel ? { hasToken: urls.cancel.includes("token=") } : null,
      viewSubscription: urls.viewSubscription
        ? { hasToken: urls.viewSubscription.includes("token=") }
        : null,
    },
  });
}
