import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { OwnerBookingsClient } from "@/components/features/booking/owner-bookings-client";
import { getOwnerNavItems } from "@/components/features/owner/owner-nav";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { listOwnerBookings } from "@/services/booking.service";
import { getOwnerOverviewMetrics } from "@/services/owner-dashboard.service";

export const metadata: Metadata = {
  title: "Owner — Booking Requests & History",
};

async function OwnerBookingsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/owner-login?next=/owner/bookings");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "owner") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const [bookings, metrics] = await Promise.all([
    listOwnerBookings(),
    getOwnerOverviewMetrics(),
  ]);

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems(
        "/owner/bookings",
        metrics.unreadNotificationsCount,
      )}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Booking Requests &amp; Fulfillment
          </h1>
          <p className="text-sm text-slate-600">
            Respond to incoming booking requests before expiration, manage
            cancellations, and mark finished sessions completed.
          </p>
        </div>

        <OwnerBookingsClient bookings={bookings} />
      </div>
    </PortalShell>
  );
}

export default function OwnerBookingsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <OwnerBookingsContent />
    </Suspense>
  );
}
