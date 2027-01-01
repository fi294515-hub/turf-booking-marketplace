import type { Metadata } from "next";
import { Suspense } from "react";

import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { AdminSecurityClient } from "@/components/features/admin/admin-security-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { ConfigurationError } from "@/lib/errors";
import {
  getAdminSecurityDashboardData,
  type AdminSecurityDashboardData,
} from "@/services/admin-security.service";
import { requireAdminPageSession } from "@/services/auth-context.service";

export const metadata: Metadata = {
  title: "Admin — Security, MFA & Approvals",
};

async function AdminSecurityContent() {
  const { user, security } = await requireAdminPageSession("/admin/security");

  let data: AdminSecurityDashboardData | null = null;
  let configError: string | null = null;

  try {
    data = await getAdminSecurityDashboardData();
  } catch (error) {
    if (error instanceof ConfigurationError) {
      configError = error.message;
    } else {
      throw error;
    }
  }

  return (
    <PortalShell
      portalTitle="Administrator Control Panel"
      user={user}
      logoutRedirect="/admin-login"
      navItems={getAdminNavItems("/admin/security")}
    >
      {configError || !data ? (
        <Alert variant="error" title="Service Unavailable — Configuration Error">
          {configError ??
            "Required server credentials are missing. Security governance controls are disabled until configured."}
        </Alert>
      ) : (
        <AdminSecurityClient
          currentAdminId={user.id}
          security={security}
          data={data}
        />
      )}
    </PortalShell>
  );
}

export default function AdminSecurityPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminSecurityContent />
    </Suspense>
  );
}
