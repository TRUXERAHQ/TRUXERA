import { connection } from "next/server";
import { getPaddleClient } from "@/src/billing/paddle/client";

export async function GET() {
  await connection();
  const paddle = getPaddleClient();
  if (!paddle) {
    return Response.json({ error: "paddle not configured" }, { status: 500 });
  }

  const subscription = await paddle.subscriptions.get(
    "sub_01m8hhftrw1yksw4saw700wq6y",
  );

  // Read-only diagnostic: status + scheduled change only.
  // Management URLs are bearer portal links — never returned.
  return Response.json({
    status: subscription.status,
    scheduledChange: subscription.scheduledChange ?? null,
    hasCancelUrl: Boolean(subscription.managementUrls?.cancel),
    hasUpdatePaymentUrl: Boolean(subscription.managementUrls?.updatePaymentMethod),
    billingCycle: subscription.billingCycle ?? null,
  });
}
