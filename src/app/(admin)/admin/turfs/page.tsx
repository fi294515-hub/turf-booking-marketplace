import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { TurfManagementClient } from "@/components/features/admin/turf-management-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { ConfigurationError } from "@/lib/errors";
import {
  listOwnersForAdmin,
  type AdminOwnerListItem,
} from "@/services/admin-owners.service";
import {
  listTurfsForAdmin,
  type AdminTurfListItem,
} from "@/services/admin-turfs.service";
import { getCurrentUserContext } from "@/services/auth-context.service";

export const metadata: Metadata = {
  title: "Admin — Turfs & Approvals",
};

async function AdminTurfsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/admin-login?next=/admin/turfs");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "admin") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  let turfs: AdminTurfListItem[] = [];
  let owners: AdminOwnerListItem[] = [];
  let configMissing = false;

  try {
    [turfs, owners] = await Promise.all([
      listTurfsForAdmin(),
      listOwnersForAdmin(),
    ]);
  } catch (error) {
    if (error instanceof ConfigurationError) {
      configMissing = true;
    } else {
      throw error;
    }
  }

  return (
    <PortalShell
      portalTitle="Administrator Control Panel"
      user={user}
      logoutRedirect="/admin-login"
      navItems={getAdminNavItems("/admin/turfs")}
    >
      {configMissing ? (
        <Alert variant="warning" title="Service-Role Key Required">
          Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> in your server
          environment to manage turf listings and approvals.
        </Alert>
      ) : (
        <TurfManagementClient turfs={turfs} owners={owners} />
      )}
    </PortalShell>
  );
}

export default function AdminTurfsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminTurfsContent />
    </Suspense>
  );
}
