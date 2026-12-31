import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getOwnerNavItems } from "@/components/features/owner/owner-nav";
import { OwnerPaymentsClient } from "@/components/features/payments/owner-payments-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getOwnerOverviewMetrics } from "@/services/owner-dashboard.service";
import { listScopedPayments } from "@/services/payment.service";

export const metadata: Metadata = {
  title: "Owner — Payment Verification",
};

async function OwnerPaymentsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/owner-login?next=/owner/payments");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "owner") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const [payments, metrics] = await Promise.all([
    listScopedPayments(),
    getOwnerOverviewMetrics(),
  ]);

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems(
        "/owner/payments",
        metrics.unreadNotificationsCount,
      )}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Direct Customer Payment Verification
          </h1>
          <p className="text-sm text-slate-600">
            Inspect submitted transaction references and private payment
            screenshots, verify receipt to confirm bookings, or mark cash
            received at the venue.
          </p>
        </div>

        <OwnerPaymentsClient payments={payments} />
      </div>
    </PortalShell>
  );
}

export default function OwnerPaymentsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <OwnerPaymentsContent />
    </Suspense>
  );
}
