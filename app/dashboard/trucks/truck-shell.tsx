import type { ReactNode } from "react";
import Link from "next/link";
import { signOutUser } from "@/app/auth-actions";
import type { Models } from "@/src/prisma/contract";
import { buttonSecondaryClass } from "../ui";
import DashboardNav from "../dashboard-nav";
import RememberOrganization from "../remember-organization";
import { resolveTruxeraStaffAccess } from "@/src/auth/truxera-staff";

export type ActiveSection =
  | "dashboard"
  | "command-center"
  | "daily-summary"
  | "executive-report"
  | "operational-history"
  | "trucks"
  | "drivers"
  | "loads"
  | "dispatch"
  | "feedback"
  | "support"
  | "help"
  | "settings"
  | "billing"
  | "account"
  | "notifications";

type Props = {
  organizations: Models.public_Organization[];
  organization: Models.public_Organization;
  children: ReactNode;
  activeSection?: ActiveSection;
  hero?: ReactNode;
};

export default async function TruckShell({
  organizations,
  organization,
  children,
  activeSection = "trucks",
  hero,
}: Props) {
  // Server-side staff check for the Admin nav entry only — the /admin
  // routes re-verify via requireTruxeraStaff(); this flag merely controls
  // visibility and is never treated as authorization.
  const isTruxeraStaff = (await resolveTruxeraStaffAccess()).ok;
  const orgQuery = `organizationId=${encodeURIComponent(organization.id)}`;
  const sectionPath =
    activeSection === "dashboard" ? "/" : `/dashboard/${activeSection}`;

  return (
    <main className="min-h-screen bg-background text-[var(--text)]">
      <RememberOrganization organizationId={organization.id} />
      <header className="sticky top-0 z-20 border-b border-[var(--v3-glass-border)] bg-[var(--header-bg)] shadow-[var(--v3-glass-shadow-sm)] backdrop-blur-md">
        <div className="mx-auto max-w-[1680px] px-4 sm:px-6 lg:px-8">
          <div className="flex h-12 items-center justify-between gap-3 xl:h-14 xl:gap-4">
            <div className="flex min-w-0 items-center gap-6">
              <Link
                href={`/?${orgQuery}`}
                className="flex shrink-0 items-center gap-2"
                aria-label="TRUXERA dashboard"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--primary-strong)] text-[11px] font-bold text-white xl:h-7 xl:w-7 xl:text-xs">
                  T
                </span>
                <span className="text-base font-bold tracking-tight text-[var(--text)]">
                  TRUXERA
                </span>
              </Link>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {organizations.length > 1 && (
                <form action={sectionPath} method="get" className="flex gap-1.5">
                  <label className="sr-only" htmlFor="truck-organization">
                    Organization
                  </label>
                  <select
                    id="truck-organization"
                    name="organizationId"
                    defaultValue={organization.id}
                    className="max-w-40 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2.5 py-1.5 text-sm text-[var(--text)] lg:max-w-52"
                  >
                    {organizations.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <button className={buttonSecondaryClass}>Switch</button>
                </form>
              )}
              <span className="hidden max-w-40 truncate text-sm text-[var(--text-muted)] xl:block">
                {organization.name}
              </span>
              {/* Desktop theme-toggle portal target — filled by DashboardNav
                  on the Dashboard page only */}
              <div id="truxera-theme-toggle" className="hidden xl:block" />
              <form action={signOutUser} className="hidden xl:block">
                <button className={buttonSecondaryClass}>Sign out</button>
              </form>
              {/* Mobile header controls (theme toggle + menu) are portaled
                  here by DashboardNav so they share the TRUXERA header row */}
              <div id="truxera-mobile-controls" />
            </div>
          </div>
          {!hero && (
            <DashboardNav
              orgQuery={orgQuery}
              organizationId={organization.id}
              activeSection={activeSection}
              isTruxeraStaff={isTruxeraStaff}
            />
          )}
        </div>
      </header>
      {hero && (
        <>
          <div className="mx-auto max-w-[1680px] px-4 pt-0 sm:px-6 lg:px-8 xl:pt-4">
            {hero}
          </div>
          <div className="sticky top-14 z-20 hidden border-t border-[var(--header-border)] bg-[var(--header-bg)] shadow-[var(--glass-shadow)] backdrop-blur-md xl:block">
            <div className="mx-auto max-w-[1680px] px-4 sm:px-6 lg:px-8">
              <DashboardNav
                orgQuery={orgQuery}
                organizationId={organization.id}
                activeSection={activeSection}
                isTruxeraStaff={isTruxeraStaff}
              />
            </div>
          </div>
        </>
      )}
      <div className="mx-auto max-w-[1680px] px-4 pb-6 pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pb-8 lg:pt-8">
        {children}
      </div>
    </main>
  );
}
