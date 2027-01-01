import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { CustomerManagementClient } from "@/components/features/admin/customer-management-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { ConfigurationError } from "@/lib/errors";
import { listCustomersForAdmin } from "@/services/admin-customers.service";
import { requireAdminPageSession } from "@/services/auth-context.service";

export const metadata: Metadata = {
  title: "Admin — Customer Management",
};

async function AdminCustomersContent({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const [params, { user }] = await Promise.all([
    searchParams,
    requireAdminPageSession("/admin/customers"),
  ]);

  let configMissing = false;
  let result = {
    items: [] as Awaited<ReturnType<typeof listCustomersForAdmin>>["items"],
    total: 0,
    page: 1,
    totalPages: 1,
  };

  try {
    result = await listCustomersForAdmin({
      search: params.q,
      status: params.status,
      page: params.page ? Number(params.page) : 1,
    });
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
      navItems={getAdminNavItems("/admin/customers")}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-3xl font-black italic uppercase tracking-tight text-ink">
            Customer Management ({result.total})
          </h1>
          <p className="text-sm text-muted">
            Inspect registered player accounts, booking counts, and suspend or
            reactivate restricted access with full audit logging.
          </p>
        </div>

        <form
          method="get"
          action="/admin/customers"
          className="flex flex-wrap gap-3 rounded-xl border border-line bg-surface p-4"
        >
          <input
            type="search"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Search name, email, or phone..."
            className="h-10 min-w-[220px] flex-1 rounded-lg border border-control bg-paper px-3 text-xs text-ink placeholder:text-control"
          />
          <select
            name="status"
            defaultValue={params.status ?? "all"}
            className="h-10 rounded-lg border border-control bg-paper px-3 text-xs text-ink"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
          <button
            type="submit"
            className="h-10 rounded-lg bg-violet px-5 text-xs font-bold text-white hover:bg-violet-hover cursor-pointer"
          >
            Filter
          </button>
          <Link
            href="/admin/customers"
            className="inline-flex h-10 items-center rounded-lg border border-control bg-paper px-4 text-xs font-bold text-muted hover:text-ink"
          >
            Reset
          </Link>
        </form>

        {configMissing ? (
          <Alert variant="warning" title="Service-Role Key Required">
            Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> to manage customer
            accounts.
          </Alert>
        ) : (
          <>
            <CustomerManagementClient customers={result.items} />
            {result.totalPages > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-xs text-muted">
                <span>
                  Page <strong className="text-ink">{result.page}</strong> of{" "}
                  <strong className="text-ink">{result.totalPages}</strong> (
                  {result.total} total customers)
                </span>
                <div className="flex items-center gap-2">
                  {result.page > 1 ? (
                    <Link
                      href={`/admin/customers?${new URLSearchParams({
                        ...(params.q ? { q: params.q } : {}),
                        ...(params.status && params.status !== "all"
                          ? { status: params.status }
                          : {}),
                        page: String(result.page - 1),
                      }).toString()}`}
                      className="inline-flex h-8 items-center rounded-lg border border-control bg-paper px-3 font-bold text-ink hover:border-accent hover:text-accent"
                    >
                      ← Previous
                    </Link>
                  ) : null}
                  {result.page < result.totalPages ? (
                    <Link
                      href={`/admin/customers?${new URLSearchParams({
                        ...(params.q ? { q: params.q } : {}),
                        ...(params.status && params.status !== "all"
                          ? { status: params.status }
                          : {}),
                        page: String(result.page + 1),
                      }).toString()}`}
                      className="inline-flex h-8 items-center rounded-lg border border-control bg-paper px-3 font-bold text-ink hover:border-accent hover:text-accent"
                    >
                      Next →
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </PortalShell>
  );
}

export default function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminCustomersContent searchParams={searchParams} />
    </Suspense>
  );
}
