import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getOwnerNavItems } from "@/components/features/owner/owner-nav";
import { OwnerTurfManager } from "@/components/features/owner/owner-turf-manager";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getDhakaDateKey } from "@/lib/utils/datetime";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getUnreadNotificationCount } from "@/services/notification.service";
import { listOwnerAssignedTurfs } from "@/services/owner-turfs.service";

export const metadata: Metadata = {
  title: "Owner — My Turfs & Availability",
};

async function OwnerTurfsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/owner-login?next=/owner/turfs");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "owner") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const [turfs, unreadCount] = await Promise.all([
    listOwnerAssignedTurfs(),
    getUnreadNotificationCount(),
  ]);

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems("/owner/turfs", unreadCount)}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-ink">
            Assigned Turfs &amp; Availability Management
          </h1>
          <p className="text-sm text-muted">
            Update facility details, upload turf photos, configure weekly hours
            and pricing rules, and schedule maintenance blocks.
          </p>
        </div>

        <OwnerTurfManager turfs={turfs} todayDhaka={getDhakaDateKey()} />
      </div>
    </PortalShell>
  );
}

export default function OwnerTurfsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <OwnerTurfsContent />
    </Suspense>
  );
}
