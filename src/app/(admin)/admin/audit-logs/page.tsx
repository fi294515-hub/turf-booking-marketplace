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
import { listAuditLogsForAdmin } from "@/services/admin-overview.service";
import { getCurrentUserContext } from "@/services/auth-context.service";

export const metadata: Metadata = {
  title: "Admin — Audit Logs",
};

const ENTITY_FILTERS = [
  { key: "all", label: "All Entities" },
  { key: "turfs", label: "Turfs" },
  { key: "owner_profiles", label: "Owner Profiles" },
  { key: "users", label: "Users" },
  { key: "platform_settings", label: "Settings" },
] as const;

async function AuditLogsContent({
  searchParams,
}: {
  searchParams: Promise<{ entityType?: string; page?: string }>;
}) {
  const [params, user] = await Promise.all([
    searchParams,
    getCurrentUserContext(),
  ]);

  if (!user) redirect("/admin-login?next=/admin/audit-logs");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "admin") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const entityType = params.entityType ?? "all";
  const page = Math.max(1, Number(params.page) || 1);

  let configMissing = false;
  let result: Awaited<ReturnType<typeof listAuditLogsForAdmin>> = {
    items: [],
    total: 0,
    page: 1,
    pageSize: 25,
    totalPages: 0,
  };

  try {
    result = await listAuditLogsForAdmin({ entityType, page, pageSize: 25 });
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
      navItems={getAdminNavItems("/admin/audit-logs")}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Immutable Administrative Audit Logs ({result.total})
          </h1>
          <p className="text-sm text-slate-600">
            Append-only security record of owner invitations, verifications, turf
            approvals/rejections, suspensions, and policy changes.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {ENTITY_FILTERS.map((f) => (
            <Link
              key={f.key}
              href={
                f.key === "all"
                  ? "/admin/audit-logs"
                  : `/admin/audit-logs?entityType=${encodeURIComponent(f.key)}`
              }
              className={
                entityType === f.key
                  ? "rounded-full bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white"
                  : "rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              }
            >
              {f.label}
            </Link>
          ))}
        </div>

        {configMissing ? (
          <Alert variant="warning" title="Service-Role Key Required">
            Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> in your server
            environment to inspect administrative audit logs.
          </Alert>
        ) : result.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
            No audit log records found for this filter.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Timestamp (Asia/Dhaka)</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {formatDhakaDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="neutral">{log.action}</Badge>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {log.actorName}
                      {log.actorRole ? (
                        <span className="ml-1 text-slate-500">
                          ({log.actorRole})
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {log.entityType}
                      {log.entityId ? (
                        <span className="block text-[10px] text-slate-400">
                          {log.entityId}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {log.reason ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {result.totalPages > 1 ? (
          <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
            <span>
              Page {result.page} of {result.totalPages}
            </span>
            <div className="flex gap-2">
              {result.page > 1 ? (
                <Link
                  href={`/admin/audit-logs?entityType=${encodeURIComponent(entityType)}&page=${result.page - 1}`}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Previous
                </Link>
              ) : null}
              {result.page < result.totalPages ? (
                <Link
                  href={`/admin/audit-logs?entityType=${encodeURIComponent(entityType)}&page=${result.page + 1}`}
                  className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                >
                  Next
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </PortalShell>
  );
}

export default function AdminAuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ entityType?: string; page?: string }>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AuditLogsContent searchParams={searchParams} />
    </Suspense>
  );
}
