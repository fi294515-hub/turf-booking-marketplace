import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminMfaClient } from "@/components/features/admin/admin-mfa-client";
import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { requireAdminPageSession } from "@/services/auth-context.service";

export const metadata: Metadata = {
  title: "Admin MFA Verification",
};

async function AdminMfaContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; mode?: string }>;
}) {
  const [params, { user, security }] = await Promise.all([
    searchParams,
    requireAdminPageSession("/admin/mfa"),
  ]);

  const nextPath =
    params.next && params.next.startsWith("/admin") ? params.next : "/admin";

  return (
    <PortalShell
      portalTitle="Administrator Control Panel"
      user={user}
      logoutRedirect="/admin-login"
      navItems={getAdminNavItems("/admin/mfa")}
    >
      <AdminMfaClient
        adminEmail={user.email}
        nextPath={nextPath}
        isReauthMode={params.mode === "reauth"}
        initialAal={security.aal}
        initialHasFactor={security.hasVerifiedTotpFactor}
        recentAuthFresh={security.recentAuthFresh}
        recentAuthMaxAgeMinutes={security.recentAuthMaxAgeMinutes}
      />
    </PortalShell>
  );
}

export default function AdminMfaPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; mode?: string }>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminMfaContent searchParams={searchParams} />
    </Suspense>
  );
}
