import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { CustomerBookingsClient } from "@/components/features/booking/customer-bookings-client";
import { getCustomerNavItems } from "@/components/features/customer/customer-nav";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { ConfigurationError } from "@/lib/errors";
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

  let configError: string | null = null;
  let bookings: Awaited<ReturnType<typeof listCustomerBookings>> = [];
  let policies = { cashAtVenueEnabled: false };
  let reviewedBookingIds: string[] = [];
  let unreadCount = 0;

  try {
    [bookings, policies, reviewedBookingIds, unreadCount] = await Promise.all([
      listCustomerBookings(),
      getPlatformPolicies(),
      listReviewedBookingIdsForCustomer(),
      getUnreadNotificationCount(),
    ]);
  } catch (error) {
    if (error instanceof ConfigurationError) {
      configError = error.message;
    } else {
      throw error;
    }
  }

  return (
    <PortalShell
      portalTitle="Customer Account"
      user={user}
      logoutRedirect="/login"
      navItems={getCustomerNavItems("/account/bookings", unreadCount)}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-ink">My Bookings</h1>
          <p className="text-sm text-muted">
            Track pending requests, payment deadlines, confirmed matches, write
            verified reviews, or rebook previous turfs.
          </p>
        </div>

        {configError ? (
          <Alert variant="error" title="Bookings Temporarily Unavailable">
            {configError}
          </Alert>
        ) : (
          <CustomerBookingsClient
            bookings={bookings}
            createdReference={params.created}
            cashAtVenueEnabled={policies.cashAtVenueEnabled}
            reviewedBookingIds={reviewedBookingIds}
          />
        )}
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
