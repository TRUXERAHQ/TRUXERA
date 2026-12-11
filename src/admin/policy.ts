/**
 * Pure policy helpers for TRUXERA internal admin surfaces.
 * Free of next/* and "@/" imports so node:test can load it.
 */

export type AdminUserStatus = "ACTIVE" | "SUSPENDED" | "BLOCKED" | "REMOVED";

export type AdminUserAction =
  | "SUSPEND"
  | "UNSUSPEND"
  | "BLOCK"
  | "UNBLOCK"
  | "REMOVE";

const USER_STATUS_SET = new Set<AdminUserStatus>([
  "ACTIVE",
  "SUSPENDED",
  "BLOCKED",
  "REMOVED",
]);

export function isAdminUserStatus(value: unknown): value is AdminUserStatus {
  return typeof value === "string" && USER_STATUS_SET.has(value as AdminUserStatus);
}

/**
 * Legal account-status transitions. REMOVED is terminal — a removed account
 * cannot be reactivated through this surface (re-onboarding creates a new
 * user identity path instead). ACTIVE is reachable only via UNSUSPEND /
 * UNBLOCK from the corresponding restricted state.
 */
const TRANSITIONS: Record<AdminUserStatus, Partial<Record<AdminUserAction, AdminUserStatus>>> = {
  ACTIVE: { SUSPEND: "SUSPENDED", BLOCK: "BLOCKED", REMOVE: "REMOVED" },
  SUSPENDED: { UNSUSPEND: "ACTIVE", BLOCK: "BLOCKED", REMOVE: "REMOVED" },
  BLOCKED: { UNBLOCK: "ACTIVE", REMOVE: "REMOVED" },
  REMOVED: {},
};

export function resolveUserStatusTransition(
  current: AdminUserStatus,
  action: AdminUserAction,
): AdminUserStatus | null {
  return TRANSITIONS[current]?.[action] ?? null;
}

/** Actions that mutate access and therefore require explicit confirmation. */
export const DESTRUCTIVE_USER_ACTIONS = new Set<AdminUserAction>([
  "SUSPEND",
  "BLOCK",
  "REMOVE",
]);

export type AdminSupportStatus =
  | "OPEN"
  | "IN_PROGRESS"
  | "WAITING_FOR_CUSTOMER"
  | "RESOLVED"
  | "CLOSED";

const SUPPORT_STATUS_SET = new Set<AdminSupportStatus>([
  "OPEN",
  "IN_PROGRESS",
  "WAITING_FOR_CUSTOMER",
  "RESOLVED",
  "CLOSED",
]);

export function isAdminSupportStatus(value: unknown): value is AdminSupportStatus {
  return typeof value === "string" && SUPPORT_STATUS_SET.has(value as AdminSupportStatus);
}

export type AdminFeedbackStatus = "NEW" | "RESPONDED" | "ARCHIVED";

const FEEDBACK_STATUS_SET = new Set<AdminFeedbackStatus>([
  "NEW",
  "RESPONDED",
  "ARCHIVED",
]);

export function isAdminFeedbackStatus(value: unknown): value is AdminFeedbackStatus {
  return typeof value === "string" && FEEDBACK_STATUS_SET.has(value as AdminFeedbackStatus);
}
