import { connection } from "next/server";
import { getPaddleClient } from "@/src/billing/paddle/client";

function maskEmail(email: string | null | undefined) {
  if (!email) return null;
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 2)}***@${domain}`;
}

export async function GET() {
  await connection();
  const paddle = getPaddleClient();
  if (!paddle) {
    return Response.json({ error: "paddle not configured" }, { status: 500 });
  }

  const subscription = await paddle.subscriptions.get(
    "sub_01m8kkfzvn05gpgv0xsfymxq5k",
  );

  const customerId = subscription.customerId;
  const customer = await paddle.customers.get(customerId);

  const cancelUrl = subscription.managementUrls?.cancel ?? null;

  return Response.json({
    subscriptionStatus: subscription.status,
    scheduledChange: subscription.scheduledChange ?? null,
    billingCycle: subscription.billingCycle ?? null,
    customerId,
    customerEmailMasked: maskEmail(customer.email),
    customerEmailMatchesExpected:
      customer.email?.toLowerCase() === "haidershama01@gmail.com",
    hasCancelUrl: Boolean(cancelUrl),
    cancelUrlHasAuthToken: cancelUrl ? cancelUrl.includes("token=") : null,
    hasUpdatePaymentUrl: Boolean(
      subscription.managementUrls?.updatePaymentMethod,
    ),
    hasViewSubscriptionUrl: Boolean(subscription.managementUrls?.viewSubscription),
    customerCreatedAt: customer.createdAt,
  });
}
