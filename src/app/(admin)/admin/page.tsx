import {
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  PauseCircle,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { ConfigurationError } from "@/lib/errors";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import {
  getAdminOverviewMetrics,
  listAuditLogsForAdmin,
} from "@/services/admin-overview.service";
import { getCurrentUserContext } from "@/services/auth-context.service";

export const metadata: Metadata = {
  title: "Administrator Overview",
};

async function AdminOverviewContent() {
  const user = await getCurrentUserContext();

  if (!user) {
    redirect("/admin-login?next=/admin");
  }
  if (user.status === "suspended") {
    redirect("/suspended");
  }
  if (user.role !== "admin") {
    redirect(ROLE_DASHBOARD_ROUTES[user.role]);
  }

  let configMissing = false;
  let metrics = {
    totalCustomers: 0,
    totalOwners: 0,
    pendingOwnerVerifications: 0,
    totalApprovedTurfs: 0,
    pendingTurfApprovals: 0,
    suspendedTurfs: 0,
    totalBookings: 0,
  };
  let recentLogs: Awaited<ReturnType<typeof listAuditLogsForAdmin>>["items"] = [];

  try {
    const [m, logs] = await Promise.all([
      getAdminOverviewMetrics(),
      listAuditLogsForAdmin({ page: 1, pageSize: 8 }),
    ]);
    metrics = m;
    recentLogs = logs.items;
  } catch (error) {
    if (error instanceof ConfigurationError) {
      configMissing = true;
    } else {
      throw error;
    }
  }

  const metricCards = [
    {
      label: "Total Customers",
      value: metrics.totalCustomers,
      icon: Users,
      href: "/admin/audit-logs",
    },
    {
      label: "Total Turf Owners",
      value: metrics.totalOwners,
      sub: `${metrics.pendingOwnerVerifications} pending verification`,
      icon: Building2,
      href: "/admin/owners",
    },
    {
      label: "Approved Active Turfs",
      value: metrics.totalApprovedTurfs,
      icon: CheckCircle2,
      href: "/admin/turfs",
    },
    {
      label: "Pending Turf Approvals",
      value: metrics.pendingTurfApprovals,
      icon: Clock,
      href: "/admin/turfs",
    },
    {
      label: "Suspended Turfs",
      value: metrics.suspendedTurfs,
      icon: PauseCircle,
      href: "/admin/turfs",
    },
    {
      label: "Total Bookings",
      value: metrics.totalBookings,
      icon: ShieldCheck,
      href: "/admin/bookings",
    },
  ];

  return (
    <PortalShell
      portalTitle="Administrator Control Panel"
      user={user}
      logoutRedirect="/admin-login"
      navItems={getAdminNavItems("/admin")}
    >
      <div className="space-y-6">
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-6">
          <div>
            <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase">
              <span className="h-[3px] w-4 -skew-x-20 bg-accent" />
              Platform governance
            </p>
            <h1 className="mt-1 font-display text-3xl font-black italic uppercase tracking-tight text-ink sm:text-4xl">
              Marketplace control panel
            </h1>
            <p className="mt-1 text-sm text-muted">
              Live database counts for onboarding, turf approvals, and
              governance activity (Asia/Dhaka).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/analytics"
              className="inline-flex min-h-10 items-center rounded-lg border border-lime/50 bg-lime/12 px-4 text-xs font-extrabold text-lime transition-colors hover:bg-lime hover:text-paper"
            >
              Live Daily Analytics
            </Link>
            <Link
              href="/admin/owners"
              className="inline-flex min-h-10 items-center rounded-lg border border-control bg-raised px-4 text-xs font-bold text-ink transition-colors hover:border-accent hover:text-accent"
            >
              Manage Owners
            </Link>
            <Link
              href="/admin/turfs"
              className="inline-flex min-h-10 items-center rounded-lg bg-violet px-4 text-xs font-bold text-white transition-colors hover:bg-violet-hover"
            >
              Review Turf Queue
            </Link>
          </div>
        </section>

        {configMissing ? (
          <Alert variant="error" title="Service Unavailable — Configuration Error">
            Required server database credentials (<code>SUPABASE_SERVICE_ROLE_KEY</code>) are
            missing or invalid. Platform-wide admin metrics, onboarding, and
            audit logs are disabled (fail-closed) until server configuration is
            restored. Verify readiness at <code>/api/ready</code>.
          </Alert>
        ) : (
          <>
            <section
              aria-label="Platform overview metrics"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            >
              {metricCards.map((card) => {
                const Icon = card.icon;
                return (
                  <Link
                    key={card.label}
                    href={card.href}
                    className="group rounded-xl border border-line bg-surface p-5 transition-colors hover:border-accent"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-muted">
                        {card.label}
                      </span>
                      <Icon
                        className="h-4 w-4 text-lime"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-2 font-display text-4xl font-black text-ink group-hover:text-lime">
                      {card.value}
                    </p>
                    {card.sub ? (
                      <p className="mt-1 text-xs text-muted">{card.sub}</p>
                    ) : null}
                  </Link>
                );
              })}
            </section>

            <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-accent" aria-hidden="true" />
                  <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
                    Recent audit activity
                  </h2>
                </div>
                <Link
                  href="/admin/audit-logs"
                  className="text-xs font-bold text-accent hover:text-lime hover:underline"
                >
                  View full audit log →
                </Link>
              </div>

              {recentLogs.length === 0 ? (
                <p className="text-sm text-muted">
                  No administrative actions recorded yet. Every owner invite,
                  verification, turf approval, rejection, and suspension is logged
                  immutably here.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {recentLogs.map((log) => (
                    <li
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="info">{log.action}</Badge>
                          <span className="font-bold text-ink">{log.actorName}</span>
                          <span className="text-muted">({log.entityType})</span>
                        </div>
                        {log.reason ? (
                          <p className="text-muted">{log.reason}</p>
                        ) : null}
                      </div>
                      <span className="text-control">
                        {formatDhakaDateTime(log.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </PortalShell>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminOverviewContent />
    </Suspense>
  );
}
