import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { CommunicationsClient } from "@/components/features/admin/communications-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { ConfigurationError } from "@/lib/errors";
import { listCommunicationsForAdmin } from "@/services/admin-communications.service";
import { getCurrentUserContext } from "@/services/auth-context.service";

export const metadata: Metadata = {
  title: "Admin — Promotions & Announcements",
};

async function AdminCommunicationsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/admin-login?next=/admin/communications");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "admin") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  let configMissing = false;
  let data: Awaited<ReturnType<typeof listCommunicationsForAdmin>> = {
    announcements: [],
    promotions: [],
  };

  try {
    data = await listCommunicationsForAdmin();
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
      navItems={getAdminNavItems("/admin/communications")}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-3xl font-black italic uppercase tracking-tight text-ink">
            Promotions &amp; Announcements
          </h1>
          <p className="text-sm text-muted">
            Publish targeted marketplace announcements and manage promotional
            campaigns with full audit logging.
          </p>
        </div>

        {configMissing ? (
          <Alert variant="warning" title="Service-Role Key Required">
            Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> to manage
            announcements and promotions.
          </Alert>
        ) : (
          <CommunicationsClient
            announcements={data.announcements}
            promotions={data.promotions}
          />
        )}
      </div>
    </PortalShell>
  );
}

export default function AdminCommunicationsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminCommunicationsContent />
    </Suspense>
  );
}
