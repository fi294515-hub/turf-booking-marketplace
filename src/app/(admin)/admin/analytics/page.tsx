import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminAnalyticsClient } from "@/components/features/admin/admin-analytics-client";
import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { OwnerIntegrityPanel } from "@/components/features/admin/owner-integrity-panel";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { ConfigurationError } from "@/lib/errors";
import { getAdminAnalyticsReport } from "@/services/admin-analytics.service";
import { requireAdminPageSession } from "@/services/auth-context.service";
import {
  getAdminOwnerIntegrityReport,
  type OwnerIntegrityReport,
} from "@/services/integrity.service";

export const metadata: Metadata = {
  title: "Admin — Live Analytics & Daily Booking Monitoring",
};

async function AdminAnalyticsContent() {
  const { user } = await requireAdminPageSession("/admin/analytics");

  let configMissing = false;
  let initialReport: Awaited<ReturnType<typeof getAdminAnalyticsReport>> | null =
    null;
  let integrityReport: OwnerIntegrityReport | null = null;

  try {
    [initialReport, integrityReport] = await Promise.all([
      getAdminAnalyticsReport({
        preset: "today",
        basis: "created_at",
      }),
      getAdminOwnerIntegrityReport(30),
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
      navItems={getAdminNavItems("/admin/analytics")}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-ink">
            Live Analytics &amp; Daily Booking Monitoring
          </h1>
          <p className="text-sm text-muted">
            Real-time database reporting for daily bookings, verified vs
            unverified direct payments, peak Dhaka hours, and owner/turf/area
            performance.
          </p>
        </div>

        {configMissing || !initialReport ? (
          <Alert variant="warning" title="Service-Role Key Required">
            Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> in your server
            environment to run platform-wide live analytics queries and CSV
            exports.
          </Alert>
        ) : (
          <>
            <AdminAnalyticsClient initialReport={initialReport} />
            {integrityReport ? (
              <OwnerIntegrityPanel report={integrityReport} />
            ) : null}
          </>
        )}
      </div>
    </PortalShell>
  );
}

export default function AdminAnalyticsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminAnalyticsContent />
    </Suspense>
  );
}
