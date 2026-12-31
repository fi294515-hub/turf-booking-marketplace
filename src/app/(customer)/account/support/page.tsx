import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCustomerNavItems } from "@/components/features/customer/customer-nav";
import { CustomerSupportClient } from "@/components/features/trust/customer-support-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { listCustomerBookings } from "@/services/booking.service";
import {
  listScopedDisputes,
  listScopedRefundRequests,
} from "@/services/disputes-refunds.service";
import { getUnreadNotificationCount } from "@/services/notification.service";

export const metadata: Metadata = {
  title: "Support, Refunds & Disputes",
};

async function CustomerSupportContent({
  searchParams,
}: {
  searchParams: Promise<{ bookingId?: string }>;
}) {
  const [params, user] = await Promise.all([
    searchParams,
    getCurrentUserContext(),
  ]);

  if (!user) redirect("/login?next=/account/support");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "customer" && user.role !== "admin") {
    redirect(ROLE_DASHBOARD_ROUTES[user.role]);
  }

  const [bookings, refunds, disputes, unreadCount] = await Promise.all([
    listCustomerBookings(),
    listScopedRefundRequests(),
    listScopedDisputes(),
    getUnreadNotificationCount(),
  ]);

  return (
    <PortalShell
      portalTitle="Customer Account"
      user={user}
      logoutRedirect="/login"
      navItems={getCustomerNavItems("/account/support", unreadCount)}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Support, Refund Requests &amp; Disputes
          </h1>
          <p className="text-sm text-slate-600">
            Submit refund requests under platform policy or open a booking
            dispute for administrator review.
          </p>
        </div>

        <CustomerSupportClient
          bookings={bookings}
          refunds={refunds}
          disputes={disputes}
          preselectedBookingId={params.bookingId}
        />
      </div>
    </PortalShell>
  );
}

export default function CustomerSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ bookingId?: string }>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <CustomerSupportContent searchParams={searchParams} />
    </Suspense>
  );
}
