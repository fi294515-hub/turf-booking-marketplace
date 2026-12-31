import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { CustomerBookingsClient } from "@/components/features/booking/customer-bookings-client";
import { getCustomerNavItems } from "@/components/features/customer/customer-nav";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { listCustomerBookings } from "@/services/booking.service";
import { getUnreadNotificationCount } from "@/services/notification.service";
import { getPlatformPolicies } from "@/services/platform-settings.service";
import { listReviewedBookingIdsForCustomer } from "@/services/reviews.service";

export const metadata: Metadata = {
  title: "My Bookings",
};

async function CustomerBookingsContent({
  searchParams,
}: {
  searchParams: Promise<{ created?: string }>;
}) {
  const [params, user] = await Promise.all([
    searchParams,
    getCurrentUserContext(),
  ]);

  if (!user) redirect("/login?next=/account/bookings");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "customer" && user.role !== "admin") {
    redirect(ROLE_DASHBOARD_ROUTES[user.role]);
  }

  const [bookings, policies, reviewedBookingIds, unreadCount] =
    await Promise.all([
      listCustomerBookings(),
      getPlatformPolicies(),
      listReviewedBookingIdsForCustomer(),
      getUnreadNotificationCount(),
    ]);

  return (
    <PortalShell
      portalTitle="Customer Account"
      user={user}
      logoutRedirect="/login"
      navItems={getCustomerNavItems("/account/bookings", unreadCount)}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Bookings</h1>
          <p className="text-sm text-slate-600">
            Track pending requests, payment deadlines, confirmed matches, write
            verified reviews, or rebook previous turfs.
          </p>
        </div>

        <CustomerBookingsClient
          bookings={bookings}
          createdReference={params.created}
          cashAtVenueEnabled={policies.cashAtVenueEnabled}
          reviewedBookingIds={reviewedBookingIds}
        />
      </div>
    </PortalShell>
  );
}

export default function CustomerBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string }>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <CustomerBookingsContent searchParams={searchParams} />
    </Suspense>
  );
}
