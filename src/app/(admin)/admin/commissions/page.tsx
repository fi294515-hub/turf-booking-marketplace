import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { AdminCommissionsClient } from "@/components/features/commissions/admin-commissions-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { ConfigurationError } from "@/lib/errors";
import { getDhakaDateKey } from "@/lib/utils/datetime";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getAdminCommissionDashboard } from "@/services/commission.service";
import { getPlatformPolicies } from "@/services/platform-settings.service";

export const metadata: Metadata = {
  title: "Admin — Commissions & Settlements",
};

async function AdminCommissionsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/admin-login?next=/admin/commissions");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "admin") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const policies = await getPlatformPolicies();
  const defaultStatementMonth = getDhakaDateKey().slice(0, 7);

  let configMissing = false;
  let dashboard: Awaited<ReturnType<typeof getAdminCommissionDashboard>> | null =
    null;

  try {
    dashboard = await getAdminCommissionDashboard();
  } catch (error) {
    if (error instanceof ConfigurationError) {
      configMissing = true;
    } else {
      throw error;
    }
  }

  return (
    <PortalShell
      portalTitle="Administrator Control Panel"
      user={user}
      logoutRedirect="/admin-login"
      navItems={getAdminNavItems("/admin/commissions")}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Commission Ledger &amp; Settlement Control
          </h1>
          <p className="text-sm text-slate-600">
            Configure global and owner-specific commission rates, generate
            monthly statements, confirm owner settlements, record audited
            adjustments, and export CSV reports.
          </p>
        </div>

        {configMissing || !dashboard ? (
          <Alert variant="warning" title="Service-Role Key Required">
            Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> in your server
            environment to manage platform-wide commissions, monthly statements,
            and owner settlements.
          </Alert>
        ) : (
          <AdminCommissionsClient
            totalGeneratedPaisa={dashboard.totalGeneratedPaisa}
            totalAdjustmentsPaisa={dashboard.totalAdjustmentsPaisa}
            totalSettledPaisa={dashboard.totalSettledPaisa}
            totalOutstandingPaisa={dashboard.totalOutstandingPaisa}
            ownerSummaries={dashboard.ownerSummaries}
            statements={dashboard.statements}
            settlements={dashboard.settlements}
            ledger={dashboard.ledger}
            policies={policies}
            defaultStatementMonth={defaultStatementMonth}
          />
        )}
      </div>
    </PortalShell>
  );
}

export default function AdminCommissionsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminCommissionsContent />
    </Suspense>
  );
}
