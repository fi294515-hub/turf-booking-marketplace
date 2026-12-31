import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCustomerNavItems } from "@/components/features/customer/customer-nav";
import { NotificationsCenterClient } from "@/components/features/notifications/notifications-center-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";
import {
  getUnreadNotificationCount,
  listUserNotifications,
} from "@/services/notification.service";

export const metadata: Metadata = {
  title: "Notifications",
};

async function CustomerNotificationsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/login?next=/account/notifications");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "customer" && user.role !== "admin") {
    redirect(ROLE_DASHBOARD_ROUTES[user.role]);
  }

  const [items, unreadCount] = await Promise.all([
    listUserNotifications(),
    getUnreadNotificationCount(),
  ]);

  return (
    <PortalShell
      portalTitle="Customer Account"
      user={user}
      logoutRedirect="/login"
      navItems={getCustomerNavItems("/account/notifications", unreadCount)}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Notifications</h1>
          <p className="text-sm text-slate-600">
            Real-time updates for booking requests, payment verification,
            upcoming match reminders, refunds, and disputes.
          </p>
        </div>

        <NotificationsCenterClient items={items} />
      </div>
    </PortalShell>
  );
}

export default function CustomerNotificationsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <CustomerNotificationsContent />
    </Suspense>
  );
}
