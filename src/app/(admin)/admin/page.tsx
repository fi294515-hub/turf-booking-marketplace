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
      href: "/admin",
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
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Marketplace Control Panel
            </h1>
            <p className="mt-0.5 text-sm text-slate-600">
              Live database counts for onboarding, turf approvals, and governance
              activity (Asia/Dhaka).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/analytics"
              className="rounded-lg border border-emerald-700 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Live Daily Analytics
            </Link>
            <Link
              href="/admin/owners"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Manage Owners
            </Link>
            <Link
              href="/admin/turfs"
              className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Review Turf Queue
            </Link>
          </div>
        </section>

        {configMissing ? (
          <Alert variant="warning" title="Service-Role Key Required">
            Set <code>SUPABASE_SERVICE_ROLE_KEY</code> in your server environment
            to load platform-wide admin metrics and execute onboarding actions.
          </Alert>
        ) : null}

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
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-emerald-300"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {card.label}
                  </span>
                  <Icon className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                </div>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {card.value}
                </p>
                {card.sub ? (
                  <p className="mt-1 text-xs text-slate-600">{card.sub}</p>
                ) : null}
              </Link>
            );
          })}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                Recent Administrative Audit Activity
              </h2>
            </div>
            <Link
              href="/admin/audit-logs"
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              View full audit log →
            </Link>
          </div>

          {recentLogs.length === 0 ? (
            <p className="text-sm text-slate-500">
              No administrative actions recorded yet. Every owner invite,
              verification, turf approval, rejection, and suspension is logged
              immutably here.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentLogs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Badge variant="neutral">{log.action}</Badge>
                      <span className="font-semibold text-slate-900">
                        {log.actorName}
                      </span>
                      <span className="text-slate-500">({log.entityType})</span>
                    </div>
                    {log.reason ? (
                      <p className="text-slate-600">{log.reason}</p>
                    ) : null}
                  </div>
                  <span className="text-slate-500">
                    {formatDhakaDateTime(log.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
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
