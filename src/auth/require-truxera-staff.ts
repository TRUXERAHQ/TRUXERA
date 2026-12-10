import { notFound, redirect } from "next/navigation";
import {
  resolveTruxeraStaffAccess,
  type TruxeraStaffUser,
} from "./truxera-staff.ts";

/**
 * Page-level guard for TRUXERA internal staff surfaces.
 *
 * Unauthenticated visitors are sent to /login; authenticated non-staff are
 * answered with notFound() — the same boundary the support staff inbox uses,
 * which also avoids confirming the surface exists. For route handlers that
 * need a literal HTTP 403, call resolveTruxeraStaffAccess() and map
 * `reason === "not_staff"` to a 403 response instead.
 */
export async function requireTruxeraStaff(): Promise<TruxeraStaffUser> {
  const access = await resolveTruxeraStaffAccess();
  if (access.ok) return access.staff;
  if (access.reason === "unauthenticated") redirect("/login");
  notFound();
}
