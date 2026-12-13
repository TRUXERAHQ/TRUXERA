import { connection } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/auth";
import { getDashboardData } from "@/src/prisma/dashboard-data";
import { getDispatchBoardForOrganization } from "@/src/prisma/operations-data";
import {
  analyzeDeliveryRisksForOrganization,
  type DeliveryRiskAnalysis,
} from "@/src/fleet/delivery-risk";
import { getDashboardMetrics } from "@/src/dashboard/dashboard-metrics";
import { signOutUser } from "./auth-actions";
import LandingPage from "./landing";
import { checkOperationalAccess } from "@/src/billing/subscription-gate";
import TruckShell from "./dashboard/trucks/truck-shell";
import ControlTowerDashboard, {
  DashboardLoadingState,
} from "./dashboard/control-tower";
import { buttonSecondaryClass } from "./dashboard/ui";

type HomeProps = {
  searchParams: Promise<{ organizationId?: string | string[] }>;
};

export default function Home({ searchParams }: HomeProps) {
  return (
    <Suspense fallback={<DashboardLoadingState />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: HomeProps) {
  await connection();

  const session = await auth();
  if (!session?.user?.id) return <LandingPage />;

  const { organizationId } = await searchParams;
  const paramOrganizationId = Array.isArray(organizationId)
    ? organizationId[0]
    : organizationId;
  const cookieStore = await cookies();
  const requestedOrganizationId =
    paramOrganizationId ||
    cookieStore.get("truxera-organization")?.value ||
    undefined;
  const data = await getDashboardData(
    session.user.id,
    requestedOrganizationId,
  );
  if (data.organizations.length === 0) redirect("/onboarding");

  if (data.organization) {
    const allowed = await checkOperationalAccess({
      organizationId: data.organization.id,
      organizationCreatedAt: data.organization.createdAt,
    });
    if (!allowed) {
      redirect(
        `/dashboard/billing?organizationId=${encodeURIComponent(data.organization.id)}&gate=subscription`,
      );
    }
  }

  const operationalBoard = data.organization
    ? await getDispatchBoardForOrganization(
        session.user.id,
        data.organization.id,
      )
    : null;
  const metrics = getDashboardMetrics(data);
  const riskAnalyses = new Map<string, DeliveryRiskAnalysis>();

  if (operationalBoard && data.organization) {
    const riskAssignments = operationalBoard.assignments.flatMap(
      (assignment) =>
        assignment.delivery
          ? [
              {
                id: assignment.id,
                organizationId: assignment.organizationId,
                deliveryId: assignment.deliveryId,
                truckId: assignment.truckId,
                driverId: assignment.driverId,
                endedAt: assignment.endedAt,
                endReason: assignment.endReason,
                truck: assignment.truck,
                driver: assignment.driver,
                delivery: {
                  organizationId: assignment.delivery.organizationId,
                  loadId: assignment.delivery.loadId,
                },
              },
            ]
          : [],
    );
    const analyses = analyzeDeliveryRisksForOrganization({
      organizationId: data.organization.id,
      analyzedAt: new Date(),
      deliveries: operationalBoard.deliveries.map((delivery) => ({
        ...delivery,
        load: { weightKg: delivery.load.weightKg },
      })),
      trucks: operationalBoard.trucks.map((truck) => ({
        id: truck.id,
        organizationId: truck.organizationId,
        unitNumber: truck.unitNumber,
        status: truck.status,
        deactivatedAt: truck.deactivatedAt,
        capacityKg:
          truck.capacityKg === null ? null : Number(truck.capacityKg),
      })),
      drivers: operationalBoard.drivers.map((driver) => ({
        id: driver.id,
        organizationId: driver.organizationId,
        name: driver.name,
        status: driver.status,
      })),
      assignments: riskAssignments,
      events: operationalBoard.events,
    });
    for (const { deliveryId, analysis } of analyses) {
      riskAnalyses.set(deliveryId, analysis);
    }
  }

  if (!data.organization) {
    return (
      <main className="min-h-screen bg-background p-8 text-[var(--text)]">
        <div className="mx-auto max-w-lg rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-[var(--shadow)]">
          <h1 className="text-xl font-bold">No organization selected</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            No organizations are available yet. Add an organization and fleet
            records to populate this dashboard.
          </p>
          <form action={signOutUser} className="mt-6">
            <button className={buttonSecondaryClass}>Sign out</button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <TruckShell
      organizations={data.organizations}
      organization={data.organization}
      activeSection="dashboard"
    >
      <ControlTowerDashboard
        data={data}
        metrics={metrics}
        riskAnalyses={riskAnalyses}
        timeZone={data.organization.timezone}
      />
    </TruckShell>
  );
}
