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
          <h1 className="text-xl font-bold text-ink">
            Immutable Administrative Audit Logs ({result.total})
          </h1>
          <p className="text-sm text-muted">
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
                  ? "rounded-full bg-violet px-3.5 py-1.5 text-xs font-semibold text-white"
                  : "rounded-full border border-control bg-paper px-3.5 py-1.5 text-xs font-medium text-muted hover:bg-paper"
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
          <div className="rounded-xl border border-dashed border-control bg-paper p-10 text-center text-sm text-muted">
            No audit log records found for this filter.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
            <table className="min-w-full divide-y divide-line text-left text-xs">
              <thead className="bg-paper font-semibold uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3">Timestamp (Asia/Dhaka)</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {result.items.map((log) => (
                  <tr key={log.id} className="hover:bg-paper/75">
                    <td className="whitespace-nowrap px-4 py-3 text-muted">
                      {formatDhakaDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="neutral">{log.action}</Badge>
                    </td>
                    <td className="px-4 py-3 font-medium text-ink">
                      {log.actorName}
                      {log.actorRole ? (
                        <span className="ml-1 text-muted">
                          ({log.actorRole})
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-mono text-muted">
                      {log.entityType}
                      {log.entityId ? (
                        <span className="block text-[10px] text-control">
                          {log.entityId}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {log.reason ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {result.totalPages > 1 ? (
          <div className="flex items-center justify-between pt-2 text-xs text-muted">
            <span>
              Page {result.page} of {result.totalPages}
            </span>
            <div className="flex gap-2">
              {result.page > 1 ? (
                <Link
                  href={`/admin/audit-logs?entityType=${encodeURIComponent(entityType)}&page=${result.page - 1}`}
                  className="rounded-lg border border-control bg-paper px-3 py-1.5 font-semibold text-ink hover:bg-paper"
                >
                  Previous
                </Link>
              ) : null}
              {result.page < result.totalPages ? (
                <Link
                  href={`/admin/audit-logs?entityType=${encodeURIComponent(entityType)}&page=${result.page + 1}`}
                  className="rounded-lg bg-violet px-3 py-1.5 font-semibold text-white hover:bg-violet-hover"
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
