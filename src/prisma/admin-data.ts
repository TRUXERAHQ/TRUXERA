import { connectDatabase, db } from "./db";
import { isUuid } from "@/src/trucks/truck-policy";
import {
  isAdminFeedbackStatus,
  isAdminSupportStatus,
  isAdminUserStatus,
  resolveUserStatusTransition,
  type AdminFeedbackStatus,
  type AdminSupportStatus,
  type AdminUserAction,
} from "@/src/admin/policy";

/**
 * TRUXERA internal admin data access.
 *
 * Every function in this module assumes the caller has ALREADY been
 * authorized as TRUXERA staff (requireTruxeraStaff / resolveTruxeraStaffAccess
 * in the page or server action). These functions intentionally perform NO
 * organization-membership checks — they are the cross-organization staff
 * view. They return only fields safe for internal display; no credential,
 * token, or secret material exists in these models.
 */

async function writeAuditEvent(input: {
  actorUserId: string;
  actorEmail: string;
  action: string;
  targetKind: string;
  targetId?: string | null;
  targetEmail?: string | null;
  metadata?: Record<string, unknown>;
}) {
  await db.orm.public.AdminAuditEvent.create({
    actorUserId: input.actorUserId,
    actorEmail: input.actorEmail,
    action: input.action,
    targetKind: input.targetKind,
    targetId: input.targetId ?? null,
    targetEmail: input.targetEmail ?? null,
    metadata: input.metadata ? JSON.stringify(input.metadata) : null,
  });
}

export type StaffActor = { userId: string; email: string };

// ---------------------------------------------------------------------------
// Support
// ---------------------------------------------------------------------------

export async function listSupportRequestsForStaff(filters?: {
  status?: string;
  organizationId?: string;
}) {
  await connectDatabase();
  const status =
    filters?.status && isAdminSupportStatus(filters.status)
      ? (filters.status as AdminSupportStatus)
      : undefined;
  const organizationId =
    filters?.organizationId && isUuid(filters.organizationId)
      ? filters.organizationId
      : undefined;

  let query = db.orm.public.SupportRequest.orderBy((r) =>
    r.createdAt.desc(),
  );
  if (status) query = query.where({ status });
  if (organizationId) query = query.where({ organizationId });
  const rows = await query.limit(200).all();

  const [users, orgs] = await Promise.all([
    db.orm.public.User.all(),
    db.orm.public.Organization.all(),
  ]);
  const userById = new Map(users.map((u) => [u.id, u]));
  const orgById = new Map(orgs.map((o) => [o.id, o]));

  return rows.map((row) => {
    const requester = userById.get(row.requesterUserId);
    const org = orgById.get(row.organizationId);
    return {
      id: row.id,
      organizationId: row.organizationId,
      organizationName: org?.name ?? "Unknown organization",
      requesterUserId: row.requesterUserId,
      requesterName: requester?.name ?? "Unknown user",
      requesterEmail: requester?.email ?? "",
      reference: row.reference,
      subject: row.subject,
      category: row.category,
      priority: row.priority,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
    };
  });
}

export async function getSupportRequestForStaff(requestId: string) {
  if (!isUuid(requestId)) return null;
  await connectDatabase();
  const request = await db.orm.public.SupportRequest.where({
    id: requestId,
  }).first();
  if (!request) return null;

  const [messages, requester, org] = await Promise.all([
    db.orm.public.SupportMessage.where({
      organizationId: request.organizationId,
      requestId: request.id,
    })
      .orderBy((m) => m.createdAt.asc())
      .all(),
    db.orm.public.User.where({ id: request.requesterUserId }).first(),
    db.orm.public.Organization.where({
      id: request.organizationId,
    }).first(),
  ]);
  const authorIds = [
    ...new Set(
      messages
        .map((m) => m.authorUserId)
        .filter((id): id is string => typeof id === "string"),
    ),
  ];
  const authors = authorIds.length
    ? await db.orm.public.User.where({}).all()
    : [];
  const authorById = new Map(authors.map((u) => [u.id, u]));

  return {
    id: request.id,
    organizationId: request.organizationId,
    organizationName: org?.name ?? "Unknown organization",
    requesterUserId: request.requesterUserId,
    requesterName: requester?.name ?? "Unknown user",
    requesterEmail: requester?.email ?? "",
    reference: request.reference,
    subject: request.subject,
    category: request.category,
    priority: request.priority,
    status: request.status,
    description: request.description,
    relatedKind: request.relatedKind,
    relatedId: request.relatedId,
    resolutionNote: request.resolutionNote,
    resolvedAt: request.resolvedAt?.toISOString() ?? null,
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
    messages: messages.map((m) => {
      const author = m.authorUserId ? authorById.get(m.authorUserId) : undefined;
      return {
        id: m.id,
        authorKind: m.authorKind,
        authorName: author?.name ?? (m.authorKind === "SUPPORT" ? "TRUXERA Staff" : "Customer"),
        authorEmail: author?.email ?? null,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
      };
    }),
  };
}

export async function replyToSupportRequestForStaff(
  staff: StaffActor,
  requestId: string,
  body: string,
  nextStatus?: AdminSupportStatus,
) {
  if (!isUuid(requestId)) return { ok: false as const, error: "Invalid request." };
  const trimmed = body.trim();
  if (!trimmed || trimmed.length > 10000) {
    return { ok: false as const, error: "Reply must be 1–10000 characters." };
  }
  const status =
    nextStatus && isAdminSupportStatus(nextStatus) ? nextStatus : undefined;
  await connectDatabase();
  const request = await db.orm.public.SupportRequest.where({
    id: requestId,
  }).first();
  if (!request) return { ok: false as const, error: "Request not found." };

  await db.orm.public.SupportMessage.create({
    organizationId: request.organizationId,
    requestId: request.id,
    authorUserId: staff.userId,
    authorKind: "SUPPORT",
    body: trimmed,
  });
  await db.orm.public.SupportRequest.where({ id: request.id }).update({
    ...(status ? { status, resolvedAt: status === "RESOLVED" ? new Date() : null } : {}),
    updatedAt: new Date(),
  });
  await writeAuditEvent({
    actorUserId: staff.userId,
    actorEmail: staff.email,
    action: "support.reply",
    targetKind: "support_request",
    targetId: request.id,
    metadata: { status: status ?? request.status },
  });
  const requester = await db.orm.public.User.where({
    id: request.requesterUserId,
  })
    .select("email", "name")
    .first();
  return {
    ok: true as const,
    subject: request.subject,
    recipient: {
      email: requester?.email ?? null,
      name: requester?.name ?? null,
    },
  };
}

export async function setSupportRequestStatusForStaff(
  staff: StaffActor,
  requestId: string,
  status: AdminSupportStatus,
) {
  if (!isUuid(requestId) || !isAdminSupportStatus(status)) {
    return { ok: false as const, error: "Invalid request." };
  }
  await connectDatabase();
  const request = await db.orm.public.SupportRequest.where({
    id: requestId,
  }).first();
  if (!request) return { ok: false as const, error: "Request not found." };
  await db.orm.public.SupportRequest.where({ id: request.id }).update({
    status,
    resolvedAt: status === "RESOLVED" ? new Date() : null,
    updatedAt: new Date(),
  });
  await writeAuditEvent({
    actorUserId: staff.userId,
    actorEmail: staff.email,
    action: "support.status",
    targetKind: "support_request",
    targetId: request.id,
    metadata: { from: request.status, to: status },
  });
  return { ok: true as const };
}

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------

export async function listFeedbackForStaff(filters?: { status?: string }) {
  await connectDatabase();
  const status =
    filters?.status && isAdminFeedbackStatus(filters.status)
      ? (filters.status as AdminFeedbackStatus)
      : undefined;
  const rows = await db.orm.public.Feedback.orderBy((f) =>
    f.createdAt.desc(),
  )
    .limit(200)
    .all();
  const [users, orgs] = await Promise.all([
    db.orm.public.User.all(),
    db.orm.public.Organization.all(),
  ]);
  const userById = new Map(users.map((u) => [u.id, u]));
  const orgById = new Map(orgs.map((o) => [o.id, o]));

  return rows
    .filter((row) => !status || row.status === status)
    .map((row) => {
      const author = userById.get(row.userId);
      const org = orgById.get(row.organizationId);
      return {
        id: row.id,
        organizationId: row.organizationId,
        organizationName: org?.name ?? "Unknown organization",
        userId: row.userId,
        userName: author?.name ?? "Unknown user",
        userEmail: author?.email ?? "",
        type: row.type,
        subject: row.subject,
        message: row.message,
        rating: row.rating,
        status: row.status,
        response: row.response,
        respondedAt: row.respondedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      };
    });
}

export async function getFeedbackForStaff(feedbackId: string) {
  if (!isUuid(feedbackId)) return null;
  await connectDatabase();
  const row = await db.orm.public.Feedback.where({ id: feedbackId }).first();
  if (!row) return null;
  const [author, org, responder] = await Promise.all([
    db.orm.public.User.where({ id: row.userId }).first(),
    db.orm.public.Organization.where({ id: row.organizationId }).first(),
    row.respondedByUserId
      ? db.orm.public.User.where({ id: row.respondedByUserId }).first()
      : Promise.resolve(null),
  ]);
  return {
    id: row.id,
    organizationId: row.organizationId,
    organizationName: org?.name ?? "Unknown organization",
    userId: row.userId,
    userName: author?.name ?? "Unknown user",
    userEmail: author?.email ?? "",
    type: row.type,
    subject: row.subject,
    message: row.message,
    rating: row.rating,
    status: row.status,
    response: row.response,
    respondedAt: row.respondedAt?.toISOString() ?? null,
    responderName: responder?.name ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function respondToFeedbackForStaff(
  staff: StaffActor,
  feedbackId: string,
  response: string,
) {
  if (!isUuid(feedbackId)) return { ok: false as const, error: "Invalid feedback." };
  const trimmed = response.trim();
  if (!trimmed || trimmed.length > 10000) {
    return { ok: false as const, error: "Response must be 1–10000 characters." };
  }
  await connectDatabase();
  const row = await db.orm.public.Feedback.where({ id: feedbackId }).first();
  if (!row) return { ok: false as const, error: "Feedback not found." };
  const author = await db.orm.public.User.where({ id: row.userId })
    .select("email", "name")
    .first();
  await db.orm.public.Feedback.where({ id: row.id }).update({
    status: "RESPONDED",
    response: trimmed,
    respondedAt: new Date(),
    respondedByUserId: staff.userId,
    updatedAt: new Date(),
  });
  await writeAuditEvent({
    actorUserId: staff.userId,
    actorEmail: staff.email,
    action: "feedback.respond",
    targetKind: "feedback",
    targetId: row.id,
    targetEmail: author?.email ?? null,
  });
  return {
    ok: true as const,
    subject: row.subject,
    recipient: {
      email: author?.email ?? null,
      name: author?.name ?? null,
    },
  };
}

export async function setFeedbackStatusForStaff(
  staff: StaffActor,
  feedbackId: string,
  status: AdminFeedbackStatus,
) {
  if (!isUuid(feedbackId) || !isAdminFeedbackStatus(status)) {
    return { ok: false as const, error: "Invalid feedback." };
  }
  await connectDatabase();
  const row = await db.orm.public.Feedback.where({ id: feedbackId }).first();
  if (!row) return { ok: false as const, error: "Feedback not found." };
  await db.orm.public.Feedback.where({ id: row.id }).update({
    status,
    updatedAt: new Date(),
  });
  await writeAuditEvent({
    actorUserId: staff.userId,
    actorEmail: staff.email,
    action: "feedback.status",
    targetKind: "feedback",
    targetId: row.id,
    metadata: { from: row.status, to: status },
  });
  return { ok: true as const };
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export async function listUsersForStaff(search?: string) {
  await connectDatabase();
  const all = await db.orm.public.User.orderBy((u) => u.createdAt.desc()).all();
  const memberships = await db.orm.public.Membership.all();
  const orgs = await db.orm.public.Organization.all();
  const orgById = new Map(orgs.map((o) => [o.id, o]));
  const membershipsByUser = new Map<string, typeof memberships>();
  for (const m of memberships) {
    const list = membershipsByUser.get(m.userId) ?? [];
    list.push(m);
    membershipsByUser.set(m.userId, list);
  }
  const q = search?.trim().toLowerCase() ?? "";
  return all
    .filter(
      (u) =>
        !q ||
        u.email.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q),
    )
    .map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      status: u.status,
      createdAt: u.createdAt.toISOString(),
      organizations: (membershipsByUser.get(u.id) ?? []).map((m) => ({
        id: m.organizationId,
        name: orgById.get(m.organizationId)?.name ?? "Unknown",
        role: m.role,
      })),
    }));
}

export async function getUserForStaff(userId: string) {
  if (!isUuid(userId)) return null;
  await connectDatabase();
  const user = await db.orm.public.User.where({ id: userId }).first();
  if (!user) return null;
  const [memberships, orgs, supportRequests, feedback] = await Promise.all([
    db.orm.public.Membership.where({ userId: user.id }).all(),
    db.orm.public.Organization.all(),
    db.orm.public.SupportRequest.where({ requesterUserId: user.id })
      .orderBy((r) => r.createdAt.desc())
      .limit(20)
      .all(),
    db.orm.public.Feedback.where({ userId: user.id })
      .orderBy((f) => f.createdAt.desc())
      .limit(20)
      .all(),
  ]);
  const orgById = new Map(orgs.map((o) => [o.id, o]));
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    organizations: memberships.map((m) => ({
      id: m.organizationId,
      name: orgById.get(m.organizationId)?.name ?? "Unknown",
      role: m.role,
      joinedAt: m.createdAt.toISOString(),
    })),
    supportRequests: supportRequests.map((r) => ({
      id: r.id,
      subject: r.subject,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
    feedback: feedback.map((f) => ({
      id: f.id,
      subject: f.subject,
      type: f.type,
      status: f.status,
      createdAt: f.createdAt.toISOString(),
    })),
  };
}

/**
 * Applies a staff account-status action. Guards:
 *  - target must exist
 *  - transition must be legal per src/admin/policy.ts
 *  - staff cannot suspend/block/remove themselves or another TRUXERA staff
 *    account (checked by caller-supplied isStaffEmail predicate result —
 *    the email check itself lives in the staff boundary, not here)
 */
export async function setUserAccountStatusForStaff(
  staff: StaffActor,
  targetUserId: string,
  action: AdminUserAction,
  targetIsStaff: boolean,
) {
  if (!isUuid(targetUserId)) {
    return { ok: false as const, error: "Invalid user." };
  }
  if (targetUserId === staff.userId) {
    return { ok: false as const, error: "You cannot modify your own account." };
  }
  if (targetIsStaff) {
    return {
      ok: false as const,
      error: "TRUXERA staff accounts cannot be modified here.",
    };
  }
  await connectDatabase();
  const target = await db.orm.public.User.where({ id: targetUserId }).first();
  if (!target) return { ok: false as const, error: "User not found." };
  if (!isAdminUserStatus(target.status)) {
    return { ok: false as const, error: "User has an unknown status." };
  }
  const next = resolveUserStatusTransition(target.status, action);
  if (!next) {
    return {
      ok: false as const,
      error: `Cannot ${action.toLowerCase()} a ${target.status.toLowerCase()} account.`,
    };
  }
  await db.orm.public.User.where({ id: target.id }).update({
    status: next,
    updatedAt: new Date(),
  });
  await writeAuditEvent({
    actorUserId: staff.userId,
    actorEmail: staff.email,
    action: `user.${action.toLowerCase()}`,
    targetKind: "user",
    targetId: target.id,
    targetEmail: target.email,
    metadata: { from: target.status, to: next },
  });
  return { ok: true as const, status: next };
}

