import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { OwnerCommissionsClient } from "@/components/features/commissions/owner-commissions-client";
import { getOwnerNavItems } from "@/components/features/owner/owner-nav";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getOwnerCommissionDashboard } from "@/services/commission.service";
import { getOwnerOverviewMetrics } from "@/services/owner-dashboard.service";

export const metadata: Metadata = {
  title: "Owner — Commission Statements & Settlements",
};

async function OwnerCommissionsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/owner-login?next=/owner/commissions");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "owner") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const [dashboard, metrics] = await Promise.all([
    getOwnerCommissionDashboard(),
    getOwnerOverviewMetrics(),
  ]);

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems(
        "/owner/commissions",
        metrics.unreadNotificationsCount,
      )}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Platform Commissions &amp; Settlements
          </h1>
          <p className="text-sm text-slate-600">
            Track your booking-wise commission ledger, monthly statements, and
            commission settlement payments to the marketplace.
          </p>
        </div>

        <OwnerCommissionsClient
          outstandingPaisa={dashboard.outstandingPaisa}
          generatedThisMonthPaisa={dashboard.generatedThisMonthPaisa}
          totalSettledPaisa={dashboard.totalSettledPaisa}
          totalGeneratedPaisa={dashboard.totalGeneratedPaisa}
          ledger={dashboard.ledger}
          statements={dashboard.statements}
          settlements={dashboard.settlements}
        />
      </div>
    </PortalShell>
  );
}

export default function OwnerCommissionsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <OwnerCommissionsContent />
    </Suspense>
  );
}
