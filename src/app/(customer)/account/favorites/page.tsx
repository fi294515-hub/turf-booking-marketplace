import { Heart } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCustomerNavItems } from "@/components/features/customer/customer-nav";
import { TurfCard } from "@/components/features/turfs/turf-card";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getCustomerFavoriteTurfs } from "@/services/favorites.service";
import { getUnreadNotificationCount } from "@/services/notification.service";

export const metadata: Metadata = {
  title: "Favorite Turfs",
};

async function CustomerFavoritesContent() {
  const user = await getCurrentUserContext();

  if (!user) {
    redirect("/login?next=/account/favorites");
  }
  if (user.status === "suspended") {
    redirect("/suspended");
  }
  if (user.role !== "customer" && user.role !== "admin") {
    redirect(ROLE_DASHBOARD_ROUTES[user.role]);
  }

  const [favorites, unreadCount] = await Promise.all([
    getCustomerFavoriteTurfs(),
    getUnreadNotificationCount(),
  ]);

  return (
    <PortalShell
      portalTitle="Customer Account"
      user={user}
      logoutRedirect="/login"
      navItems={getCustomerNavItems("/account/favorites", unreadCount)}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Saved Favorite Turfs
            </h1>
            <p className="text-sm text-slate-600">
              Quickly compare and rebook your preferred verified football arenas.
            </p>
          </div>
          <Link
            href="/turfs"
            className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            Browse More Turfs
          </Link>
        </div>

        {favorites.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <Heart
              className="mx-auto h-9 w-9 text-slate-400"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              No saved turfs yet
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
              Tap the heart icon on any approved turf card or details page to
              bookmark it here for fast access.
            </p>
            <Link
              href="/turfs"
              className="mt-5 inline-flex items-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Find a Turf
            </Link>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {favorites.map((turf) => (
              <TurfCard
                key={turf.id}
                turf={turf}
                isSaved
                isAuthenticatedCustomer={user.role === "customer"}
              />
            ))}
          </div>
        )}
      </div>
    </PortalShell>
  );
}

export default function CustomerFavoritesPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <CustomerFavoritesContent />
    </Suspense>
  );
}
