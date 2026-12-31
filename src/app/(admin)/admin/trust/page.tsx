import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { AdminTrustClient } from "@/components/features/trust/admin-trust-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { ConfigurationError } from "@/lib/errors";
import { getCurrentUserContext } from "@/services/auth-context.service";
import {
  listScopedDisputes,
  listScopedRefundRequests,
  type DisputeItem,
  type RefundRequestItem,
} from "@/services/disputes-refunds.service";
import {
  listAdminReviews,
  type ManagedReviewItem,
} from "@/services/reviews.service";

export const metadata: Metadata = {
  title: "Admin — Disputes, Refunds & Review Moderation",
};

async function AdminTrustContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/admin-login?next=/admin/trust");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "admin") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  let configMissing = false;
  let disputes: DisputeItem[] = [];
  let refunds: RefundRequestItem[] = [];
  let reviews: ManagedReviewItem[] = [];

  try {
    [disputes, refunds, reviews] = await Promise.all([
      listScopedDisputes(),
      listScopedRefundRequests(),
      listAdminReviews(),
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
      navItems={getAdminNavItems("/admin/trust")}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Trust, Disputes, Refunds &amp; Moderation
          </h1>
          <p className="text-sm text-slate-600">
            Resolve customer/owner booking disputes, decide direct-payment
            refund requests under policy, and moderate reported reviews.
          </p>
        </div>

        {configMissing ? (
          <Alert variant="warning" title="Service-Role Key Required">
            Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> to moderate reviews
            and resolve platform-wide disputes and refund requests.
          </Alert>
        ) : (
          <AdminTrustClient
            disputes={disputes}
            refunds={refunds}
            reviews={reviews}
          />
        )}
      </div>
    </PortalShell>
  );
}

export default function AdminTrustPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminTrustContent />
    </Suspense>
  );
}
