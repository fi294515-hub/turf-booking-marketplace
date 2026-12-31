import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getOwnerNavItems } from "@/components/features/owner/owner-nav";
import { OwnerReviewsClient } from "@/components/features/reviews/owner-reviews-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getOwnerOverviewMetrics } from "@/services/owner-dashboard.service";
import { listOwnerReviews } from "@/services/reviews.service";

export const metadata: Metadata = {
  title: "Owner — Customer Reviews",
};

async function OwnerReviewsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/owner-login?next=/owner/reviews");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "owner") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const [reviews, metrics] = await Promise.all([
    listOwnerReviews(),
    getOwnerOverviewMetrics(),
  ]);

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems(
        "/owner/reviews",
        metrics.unreadNotificationsCount,
      )}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Verified Customer Reviews
          </h1>
          <p className="text-sm text-slate-600">
            View verified post-match feedback across your assigned turfs and
            publish public owner responses.
          </p>
        </div>

        <OwnerReviewsClient reviews={reviews} />
      </div>
    </PortalShell>
  );
}

export default function OwnerReviewsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <OwnerReviewsContent />
    </Suspense>
  );
}
