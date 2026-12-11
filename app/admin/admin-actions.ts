"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { resolveTruxeraStaffAccess } from "@/src/auth/truxera-staff";
import { isTruxeraStaffEmail } from "@/src/auth/truxera-staff";
import {
  sendFeedbackReplyNotification,
  sendSupportReplyNotification,
} from "@/src/lib/email";
import {
  replyToSupportRequestForStaff,
  respondToFeedbackForStaff,
  setFeedbackStatusForStaff,
  setSupportRequestStatusForStaff,
  setUserAccountStatusForStaff,
} from "@/src/prisma/admin-data";
import {
  isAdminFeedbackStatus,
  isAdminSupportStatus,
  type AdminFeedbackStatus,
  type AdminSupportStatus,
  type AdminUserAction,
} from "@/src/admin/policy";
import { db, connectDatabase } from "@/src/prisma/db";

async function requireStaffActor() {
  const access = await resolveTruxeraStaffAccess();
  if (!access.ok) redirect("/login");
  return access.staff;
}

export type AdminActionResult = { ok: boolean; error?: string };

/**
 * Absolute origin for links inside outgoing email. Derived from the
 * incoming request (same pattern as billing checkout) so preview and
 * production deployments each link to themselves. Returns "" when the
 * host cannot be determined — callers skip the email CTA in that case.
 */
async function requestOrigin(): Promise<string> {
  const headerList = await headers();
  const host =
    headerList.get("x-forwarded-host") ?? headerList.get("host") ?? "";
  const proto = headerList.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : "";
}

export async function replyToSupportAction(input: {
  requestId: string;
  body: string;
  status?: string;
}): Promise<AdminActionResult> {
  const staff = await requireStaffActor();
  const status =
    input.status && isAdminSupportStatus(input.status)
      ? (input.status as AdminSupportStatus)
      : undefined;
  const result = await replyToSupportRequestForStaff(
    staff,
    input.requestId,
    input.body,
    status,
  );
  if (!result.ok) return { ok: false, error: result.error };
  // Email is a secondary side effect: the reply is already saved. A
  // missing recipient, missing Resend config, or provider failure must
  // never fail the admin action — sendSupportReplyNotification resolves
  // to a result and never throws.
  try {
    const origin = await requestOrigin();
    if (origin) {
      await sendSupportReplyNotification({
        to: result.recipient.email,
        recipientName: result.recipient.name,
        requestSubject: result.subject,
        replyPreview: input.body,
        conversationUrl: `${origin}/dashboard/support/${input.requestId}`,
      });
    }
  } catch {
    // Defensive: notification failures are logged inside the email layer.
  }
  revalidatePath(`/admin/support/${input.requestId}`);
  revalidatePath("/admin/support");
  return { ok: true };
}

export async function setSupportStatusAction(input: {
  requestId: string;
  status: string;
}): Promise<AdminActionResult> {
  const staff = await requireStaffActor();
  if (!isAdminSupportStatus(input.status)) {
    return { ok: false, error: "Invalid status." };
  }
  const result = await setSupportRequestStatusForStaff(
    staff,
    input.requestId,
    input.status as AdminSupportStatus,
  );
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath(`/admin/support/${input.requestId}`);
  revalidatePath("/admin/support");
  return { ok: true };
}

export async function respondToFeedbackAction(input: {
  feedbackId: string;
  response: string;
}): Promise<AdminActionResult> {
  const staff = await requireStaffActor();
  const result = await respondToFeedbackForStaff(
    staff,
    input.feedbackId,
    input.response,
  );
  if (!result.ok) return { ok: false, error: result.error };
  // Same secondary-side-effect contract as support replies above.
  try {
    const origin = await requestOrigin();
    if (origin) {
      await sendFeedbackReplyNotification({
        to: result.recipient.email,
        recipientName: result.recipient.name,
        feedbackSubject: result.subject,
        responsePreview: input.response,
        conversationUrl: `${origin}/dashboard/feedback/${input.feedbackId}`,
      });
    }
  } catch {
    // Defensive: notification failures are logged inside the email layer.
  }
  revalidatePath(`/admin/feedback/${input.feedbackId}`);
  revalidatePath("/admin/feedback");
  return { ok: true };
}

export async function setFeedbackStatusAction(input: {
  feedbackId: string;
  status: string;
}): Promise<AdminActionResult> {
  const staff = await requireStaffActor();
  if (!isAdminFeedbackStatus(input.status)) {
    return { ok: false, error: "Invalid status." };
  }
  const result = await setFeedbackStatusForStaff(
    staff,
    input.feedbackId,
    input.status as AdminFeedbackStatus,
  );
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath(`/admin/feedback/${input.feedbackId}`);
  revalidatePath("/admin/feedback");
  return { ok: true };
}

const USER_ACTIONS = new Set([
  "SUSPEND",
  "UNSUSPEND",
  "BLOCK",
  "UNBLOCK",
  "REMOVE",
]);

export async function setUserStatusAction(input: {
  userId: string;
  action: string;
}): Promise<AdminActionResult> {
  const staff = await requireStaffActor();
  if (!USER_ACTIONS.has(input.action)) {
    return { ok: false, error: "Invalid action." };
  }
  // Staff-target guard: resolve the target's email and refuse if it is
  // itself on the staff allowlist.
  await connectDatabase();
  const target = await db.orm.public.User.where({ id: input.userId })
    .select("email", "status")
    .first();
  if (!target) return { ok: false, error: "User not found." };
  const targetIsStaff = isTruxeraStaffEmail(target.email);
  const result = await setUserAccountStatusForStaff(
    staff,
    input.userId,
    input.action as AdminUserAction,
    targetIsStaff,
  );
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${input.userId}`);
  return { ok: true };
}
