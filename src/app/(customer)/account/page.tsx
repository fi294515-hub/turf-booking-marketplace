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

        <section className="rounded-2xl border border-line bg-surface p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase">
                <span className="h-[3px] w-4 -skew-x-20 bg-accent" />
                Player dashboard
              </p>
              <h1 className="font-display text-3xl font-black italic uppercase tracking-tight text-ink sm:text-4xl">
                Welcome back, {user.fullName}
              </h1>
              <p className="text-sm text-muted">
                Manage your turf bookings, payment records, favorite venues,
                notifications, and support requests.
              </p>
            </div>
            <Badge variant="success">Status: {user.status}</Badge>
          </div>

          <div className="mt-6 grid gap-3.5 border-t border-line pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/account/bookings"
              className="rounded-xl border border-line bg-paper p-4 transition-colors hover:border-accent"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-muted">
                Pending &amp; Awaiting Payment
              </p>
              <p className="mt-1.5 font-display text-4xl font-black text-amber-300">
                {summary.pendingCount}
              </p>
            </Link>
            <Link
              href="/account/bookings"
              className="rounded-xl border border-line bg-paper p-4 transition-colors hover:border-lime"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-muted">
                Confirmed Bookings
              </p>
              <p className="mt-1.5 font-display text-4xl font-black text-lime">
                {summary.confirmedCount}
              </p>
            </Link>
            <Link
              href="/account/bookings"
              className="rounded-xl border border-line bg-paper p-4 transition-colors hover:border-accent"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-muted">
                Completed Matches
              </p>
              <p className="mt-1.5 font-display text-4xl font-black text-ink">
                {summary.completedCount}
              </p>
            </Link>
            <Link
              href="/account/favorites"
              className="rounded-xl border border-line bg-paper p-4 transition-colors hover:border-accent"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-muted">
                Saved Favorites
              </p>
              <p className="mt-1.5 font-display text-4xl font-black text-accent">
                {summary.favoritesCount}
              </p>
            </Link>
          </div>
        </section>

        {/* Recent Notifications */}
        <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
              Recent notifications ({summary.unreadNotificationsCount} unread)
            </h2>
            <Link
              href="/account/notifications"
              className="text-xs font-bold text-accent hover:text-lime hover:underline"
            >
              View All
            </Link>
          </div>

          {recentNotifications.length === 0 ? (
            <p className="text-xs text-muted">
              No notifications yet. Activity on your booking requests and
              payments will appear here.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {recentNotifications.map((n) => (
                <li
                  key={n.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-ink">{n.title}</p>
                    <p className="text-muted">{n.body}</p>
                  </div>
                  <span className="text-[11px] text-control">
                    {formatDhakaDateTime(n.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Profile Settings */}
        <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
          <div>
            <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
              Profile &amp; preferences
            </h2>
            <p className="text-xs text-muted">
              Signed in as <strong className="text-ink">{user.email}</strong>.
              Keep your Bangladesh mobile number updated so turf owners can
              coordinate matches.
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
