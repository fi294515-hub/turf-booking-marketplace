import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCustomerNavItems } from "@/components/features/customer/customer-nav";
import { CustomerProfileForm } from "@/components/features/customer/customer-profile-form";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getCustomerOverviewSummary } from "@/services/customer-account.service";
import { listUserNotifications } from "@/services/notification.service";

export const metadata: Metadata = {
  title: "Customer Account",
};

async function CustomerAccountContent({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const [{ notice }, user] = await Promise.all([
    searchParams,
    getCurrentUserContext(),
  ]);

  if (!user) {
    redirect("/login?next=/account");
  }
  if (user.status === "suspended") {
    redirect("/suspended");
  }
  if (user.role !== "customer" && user.role !== "admin") {
    redirect(ROLE_DASHBOARD_ROUTES[user.role]);
  }

  const [summary, recentNotifications] = await Promise.all([
    getCustomerOverviewSummary(),
    listUserNotifications(5),
  ]);

  return (
    <PortalShell
      portalTitle="Customer Account"
      user={user}
      logoutRedirect="/login"
      navItems={getCustomerNavItems("/account", summary.unreadNotificationsCount)}
    >
      <div className="space-y-6">
        {notice === "unauthorized_area" ? (
          <Alert variant="warning">
            You do not have permission to access that portal area. You have been
            returned to your customer dashboard.
          </Alert>
        ) : null}

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-xl font-bold text-slate-900">
                Welcome back, {user.fullName}
              </h1>
              <p className="text-sm text-slate-600">
                Manage your turf bookings, payment records, favorite venues,
                notifications, and support requests.
              </p>
            </div>
            <Badge variant="success">Status: {user.status}</Badge>
          </div>

          <div className="mt-6 grid gap-3 border-t border-slate-200 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/account/bookings"
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 hover:border-emerald-300"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Pending &amp; Awaiting Payment
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-700">
                {summary.pendingCount}
              </p>
            </Link>
            <Link
              href="/account/bookings"
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 hover:border-emerald-300"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Confirmed Bookings
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {summary.confirmedCount}
              </p>
            </Link>
            <Link
              href="/account/bookings"
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 hover:border-emerald-300"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Completed Matches
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {summary.completedCount}
              </p>
            </Link>
            <Link
              href="/account/favorites"
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 hover:border-emerald-300"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Saved Favorites
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {summary.favoritesCount}
              </p>
            </Link>
          </div>
        </section>

        {/* Recent Notifications */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Notifications ({summary.unreadNotificationsCount} unread)
            </h2>
            <Link
              href="/account/notifications"
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              View All
            </Link>
          </div>

          {recentNotifications.length === 0 ? (
            <p className="text-xs text-slate-600">
              No notifications yet. Activity on your booking requests and
              payments will appear here.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentNotifications.map((n) => (
                <li
                  key={n.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{n.title}</p>
                    <p className="text-slate-600">{n.body}</p>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {formatDhakaDateTime(n.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Profile Settings */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Profile &amp; Preferences
            </h2>
            <p className="text-xs text-slate-600">
              Signed in as <strong>{user.email}</strong>. Keep your Bangladesh
              mobile number updated so turf owners can coordinate matches.
            </p>
          </div>

          <CustomerProfileForm
            initialFullName={user.fullName}
            initialPhone={user.phone}
            initialPreferredCity={summary.preferredCity}
            initialPreferredArea={summary.preferredArea}
          />
        </section>
      </div>
    </PortalShell>
  );
}

export default function CustomerAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <CustomerAccountContent searchParams={searchParams} />
    </Suspense>
  );
}
