import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getOwnerNavItems } from "@/components/features/owner/owner-nav";
import { OwnerNotificationsClient } from "@/components/features/owner/owner-notifications-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { listOwnerNotifications } from "@/services/owner-dashboard.service";

export const metadata: Metadata = {
  title: "Owner — Notifications",
};

async function OwnerNotificationsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/owner-login?next=/owner/notifications");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "owner") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const notifications = await listOwnerNotifications();
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems("/owner/notifications", unreadCount)}
    >
      <OwnerNotificationsClient notifications={notifications} />
    </PortalShell>
  );
}

export default function OwnerNotificationsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <OwnerNotificationsContent />
    </Suspense>
  );
}
