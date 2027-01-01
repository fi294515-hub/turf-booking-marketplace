import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { OwnerBookingsClient } from "@/components/features/booking/owner-bookings-client";
import { getOwnerNavItems } from "@/components/features/owner/owner-nav";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { ConfigurationError } from "@/lib/errors";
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

  let configError: string | null = null;
  let bookings: Awaited<ReturnType<typeof listOwnerBookings>> = [];
  let unreadCount = 0;

  try {
    const [b, metrics] = await Promise.all([
      listOwnerBookings(),
      getOwnerOverviewMetrics(),
    ]);
    bookings = b;
    unreadCount = metrics.unreadNotificationsCount;
  } catch (error) {
    if (error instanceof ConfigurationError) {
      configError = error.message;
    } else {
      throw error;
    }
  }

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems("/owner/bookings", unreadCount)}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-ink">
            Booking Requests &amp; Fulfillment
          </h1>
          <p className="text-sm text-muted">
            Respond to incoming booking requests before expiration, manage
            cancellations, and mark finished sessions completed.
          </p>
        </div>

        {configError ? (
          <Alert variant="error" title="Booking Fulfillment Unavailable">
            {configError}
          </Alert>
        ) : (
          <OwnerBookingsClient bookings={bookings} />
        )}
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
