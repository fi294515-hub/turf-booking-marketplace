import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  BOOKING_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  ROLE_DASHBOARD_ROUTES,
} from "@/lib/config/constants";
import { ConfigurationError } from "@/lib/errors";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import { getCurrentUserContext } from "@/services/auth-context.service";
import {
  listAllBookingsForAdmin,
  type AdminBookingsPageResult,
} from "@/services/booking.service";

export const metadata: Metadata = {
  title: "Admin — Bookings Monitor",
};

interface AdminBookingsSearchParams {
  status?: string;
  paymentStatus?: string;
  q?: string;
  area?: string;
  createdFrom?: string;
  createdTo?: string;
  sessionFrom?: string;
  sessionTo?: string;
  page?: string;
}

async function AdminBookingsContent({
  searchParams,
}: {
  searchParams: Promise<AdminBookingsSearchParams>;
}) {
  const [params, user] = await Promise.all([
    searchParams,
    getCurrentUserContext(),
  ]);

  if (!user) redirect("/admin-login?next=/admin/bookings");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "admin") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  let configMissing = false;
  let result: AdminBookingsPageResult = {
    items: [],
    total: 0,
    page: 1,
    pageSize: 25,
    totalPages: 1,
  };

  try {
    result = await listAllBookingsForAdmin({
      status: params.status,
      paymentStatus: params.paymentStatus,
      search: params.q,
      area: params.area,
      createdFrom: params.createdFrom,
      createdTo: params.createdTo,
      sessionFrom: params.sessionFrom,
      sessionTo: params.sessionTo,
      page: params.page ? Number(params.page) : 1,
    });
  } catch (error) {
    if (error instanceof ConfigurationError) {
      configMissing = true;
    } else {
      throw error;
    }
  }

  function buildPageHref(nextPage: number): string {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (params.area) sp.set("area", params.area);
    if (params.status && params.status !== "all") sp.set("status", params.status);
    if (params.paymentStatus && params.paymentStatus !== "all")
      sp.set("paymentStatus", params.paymentStatus);
    if (params.createdFrom) sp.set("createdFrom", params.createdFrom);
    if (params.createdTo) sp.set("createdTo", params.createdTo);
    if (params.sessionFrom) sp.set("sessionFrom", params.sessionFrom);
    if (params.sessionTo) sp.set("sessionTo", params.sessionTo);
    if (nextPage > 1) sp.set("page", String(nextPage));
    const qs = sp.toString();
    return qs ? `/admin/bookings?${qs}` : "/admin/bookings";
  }

  return (
    <PortalShell
      portalTitle="Administrator Control Panel"
      user={user}
      logoutRedirect="/admin-login"
      navItems={getAdminNavItems("/admin/bookings")}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-3xl font-black italic uppercase tracking-tight text-ink">
            Platform Bookings Monitor ({result.total})
          </h1>
          <p className="text-sm text-muted">
            Inspect every marketplace booking across created date, session date,
            location, booking status, and payment status.
          </p>
        </div>

        <form
          method="get"
          action="/admin/bookings"
          className="grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4"
        >
          <input
            type="search"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Ref, turf, customer, owner..."
            className="h-10 rounded-lg border border-control bg-paper px-3 text-xs text-ink placeholder:text-control"
          />
          <input
            type="text"
            name="area"
            defaultValue={params.area ?? ""}
            placeholder="Area or city (e.g. Dhanmondi)"
            className="h-10 rounded-lg border border-control bg-paper px-3 text-xs text-ink placeholder:text-control"
          />
          <select
            name="status"
            defaultValue={params.status ?? "all"}
            className="h-10 rounded-lg border border-control bg-paper px-3 text-xs text-ink"
          >
            <option value="all">All Booking Statuses</option>
            {Object.entries(BOOKING_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <select
            name="paymentStatus"
            defaultValue={params.paymentStatus ?? "all"}
            className="h-10 rounded-lg border border-control bg-paper px-3 text-xs text-ink"
          >
            <option value="all">All Payment Statuses</option>
            {Object.entries(PAYMENT_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <label className="space-y-1 text-[11px] font-semibold text-muted">
            <span>Created From</span>
            <input
              type="date"
              name="createdFrom"
              defaultValue={params.createdFrom ?? ""}
              className="h-9 w-full rounded-lg border border-control bg-paper px-2.5 text-xs text-ink"
            />
          </label>
          <label className="space-y-1 text-[11px] font-semibold text-muted">
            <span>Created To</span>
            <input
              type="date"
              name="createdTo"
              defaultValue={params.createdTo ?? ""}
              className="h-9 w-full rounded-lg border border-control bg-paper px-2.5 text-xs text-ink"
            />
          </label>
          <label className="space-y-1 text-[11px] font-semibold text-muted">
            <span>Session From</span>
            <input
              type="date"
              name="sessionFrom"
              defaultValue={params.sessionFrom ?? ""}
              className="h-9 w-full rounded-lg border border-control bg-paper px-2.5 text-xs text-ink"
            />
          </label>
          <label className="space-y-1 text-[11px] font-semibold text-muted">
            <span>Session To</span>
            <input
              type="date"
              name="sessionTo"
              defaultValue={params.sessionTo ?? ""}
              className="h-9 w-full rounded-lg border border-control bg-paper px-2.5 text-xs text-ink"
            />
          </label>

          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
            <button
              type="submit"
              className="h-10 rounded-lg bg-violet px-5 text-xs font-bold text-white hover:bg-violet-hover cursor-pointer"
            >
              Filter Bookings
            </button>
            <Link
              href="/admin/bookings"
              className="inline-flex h-10 items-center rounded-lg border border-control bg-paper px-4 text-xs font-bold text-muted hover:text-ink"
            >
              Reset
            </Link>
          </div>
        </form>

        {configMissing ? (
          <Alert variant="warning" title="Service-Role Key Required">
            Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> to monitor
            platform-wide bookings.
          </Alert>
        ) : result.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-control bg-paper p-10 text-center text-sm text-muted">
            No bookings match the current filters.
          </div>
        ) : (
          <div className="space-y-3">
            {result.items.map((b) => (
              <details
                key={b.id}
                className="rounded-xl border border-line bg-surface p-4 shadow-xs"
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-ink">
                        {b.bookingReference}
                      </span>
                      <Badge
                        variant={
                          b.status === "confirmed" || b.status === "completed"
                            ? "success"
                            : b.status === "rejected" ||
                                b.status === "cancelled" ||
                                b.status === "expired" ||
                                b.status === "no_show"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {BOOKING_STATUS_LABELS[b.status]}
                      </Badge>
                      <Badge variant="neutral">
                        Payment: {PAYMENT_STATUS_LABELS[b.paymentStatus]}
                      </Badge>
                    </div>
                    <p className="text-muted">
                      <strong className="text-ink">{b.turfName}</strong> (
                      {b.turfArea}) · Customer: {b.customerName} · Owner:{" "}
                      {b.ownerName}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="font-bold text-lime">
                      {formatBdtFromPaisa(
                        parseNumericStringToPaisa(
                          b.priceSnapshotBdt.toFixed(2),
                        ),
                      )}
                    </p>
                    <p className="text-muted">
                      Session: {formatDhakaDateTime(b.slotStart)}
                    </p>
                  </div>
                </summary>

                <div className="mt-4 space-y-2 border-t border-line/70 pt-3 text-xs">
                  <p className="text-muted">
                    Created: {formatDhakaDateTime(b.createdAt)} · Session Date:{" "}
                    {b.sessionDate}
                  </p>
                  <ul className="space-y-1">
                    {b.statusHistory.map((h) => (
                      <li
                        key={h.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded bg-paper px-2.5 py-1.5"
                      >
                        <span>
                          <strong>{BOOKING_STATUS_LABELS[h.toStatus]}</strong>
                          {h.reason ? ` — ${h.reason}` : ""}
                        </span>
                        <span className="text-muted">
                          {formatDhakaDateTime(h.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            ))}

            {result.totalPages > 1 ? (
              <nav
                aria-label="Bookings pagination"
                className="flex items-center justify-between border-t border-line pt-4 text-xs"
              >
                <span className="text-muted">
                  Page {result.page} of {result.totalPages} ({result.total}{" "}
                  total)
                </span>
                <div className="flex gap-2">
                  {result.page > 1 ? (
                    <Link
                      href={buildPageHref(result.page - 1)}
                      className="rounded-lg border border-control bg-surface px-3.5 py-1.5 font-bold text-ink hover:border-accent"
                    >
                      Previous
                    </Link>
                  ) : null}
                  {result.page < result.totalPages ? (
                    <Link
                      href={buildPageHref(result.page + 1)}
                      className="rounded-lg bg-violet px-3.5 py-1.5 font-bold text-white hover:bg-violet-hover"
                    >
                      Next
                    </Link>
                  ) : null}
                </div>
              </nav>
            ) : null}
          </div>
        )}
      </div>
    </PortalShell>
  );
}

export default function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<AdminBookingsSearchParams>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminBookingsContent searchParams={searchParams} />
    </Suspense>
  );
}
