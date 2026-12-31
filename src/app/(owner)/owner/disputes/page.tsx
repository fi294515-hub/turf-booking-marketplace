import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getOwnerNavItems } from "@/components/features/owner/owner-nav";
import { OwnerDisputesClient } from "@/components/features/trust/owner-disputes-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";
import {
  listScopedDisputes,
  listScopedRefundRequests,
} from "@/services/disputes-refunds.service";
import { getOwnerOverviewMetrics } from "@/services/owner-dashboard.service";

export const metadata: Metadata = {
  title: "Owner — Disputes & Refunds",
};

async function OwnerDisputesContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/owner-login?next=/owner/disputes");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "owner") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const [disputes, refunds, metrics] = await Promise.all([
    listScopedDisputes(),
    listScopedRefundRequests(),
    getOwnerOverviewMetrics(),
  ]);

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems(
        "/owner/disputes",
        metrics.unreadNotificationsCount,
      )}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Disputes &amp; Refund Requests
          </h1>
          <p className="text-sm text-slate-600">
            Respond to customer booking disputes and track administrator refund
            decisions for your turfs.
          </p>
        </div>

        <OwnerDisputesClient disputes={disputes} refunds={refunds} />
      </div>
    </PortalShell>
  );
}

export default function OwnerDisputesPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <OwnerDisputesContent />
    </Suspense>
  );
}
