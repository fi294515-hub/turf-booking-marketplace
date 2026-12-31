import type { Metadata } from "next";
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
  type BookingListItem,
} from "@/services/booking.service";

export const metadata: Metadata = {
  title: "Admin — Bookings Monitor",
};

async function AdminBookingsContent({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; paymentStatus?: string; q?: string }>;
}) {
  const [params, user] = await Promise.all([
    searchParams,
    getCurrentUserContext(),
  ]);

  if (!user) redirect("/admin-login?next=/admin/bookings");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "admin") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  let configMissing = false;
  let bookings: BookingListItem[] = [];

  try {
    bookings = await listAllBookingsForAdmin({
      status: params.status,
      paymentStatus: params.paymentStatus,
      search: params.q,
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
      navItems={getAdminNavItems("/admin/bookings")}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Platform Bookings Monitor ({bookings.length})
          </h1>
          <p className="text-sm text-slate-600">
            Inspect every marketplace booking, separate payment states, and
            review complete status transition timelines.
          </p>
        </div>

        <form
          method="get"
          action="/admin/bookings"
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-4"
        >
          <input
            type="search"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Ref, turf, customer, owner, area..."
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <select
            name="status"
            defaultValue={params.status ?? "all"}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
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
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="all">All Payment Statuses</option>
            {Object.entries(PAYMENT_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
          >
            Filter Bookings
          </button>
        </form>

        {configMissing ? (
          <Alert variant="warning" title="Service-Role Key Required">
            Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> to monitor
            platform-wide bookings.
          </Alert>
        ) : bookings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
            No bookings match the current filters.
          </div>
        ) : (
          <div className="space-y-3">
            {bookings.map((b) => (
              <details
                key={b.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">
                        {b.bookingReference}
                      </span>
                      <Badge
                        variant={
                          b.status === "confirmed" || b.status === "completed"
                            ? "success"
                            : b.status === "rejected" ||
                                b.status === "cancelled" ||
                                b.status === "expired"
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
                    <p className="text-slate-700">
                      <strong>{b.turfName}</strong> ({b.turfArea}) · Customer:{" "}
                      {b.customerName} · Owner: {b.ownerName}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="font-bold text-emerald-800">
                      {formatBdtFromPaisa(
                        parseNumericStringToPaisa(
                          b.priceSnapshotBdt.toFixed(2),
                        ),
                      )}
                    </p>
                    <p className="text-slate-500">
                      Session: {formatDhakaDateTime(b.slotStart)}
                    </p>
                  </div>
                </summary>

                <div className="mt-4 border-t border-slate-100 pt-3 text-xs space-y-2">
                  <p className="text-slate-500">
                    Created: {formatDhakaDateTime(b.createdAt)} · Session Date:{" "}
                    {b.sessionDate}
                  </p>
                  <ul className="space-y-1">
                    {b.statusHistory.map((h) => (
                      <li
                        key={h.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 px-2.5 py-1.5"
                      >
                        <span>
                          <strong>{BOOKING_STATUS_LABELS[h.toStatus]}</strong>
                          {h.reason ? ` — ${h.reason}` : ""}
                        </span>
                        <span className="text-slate-500">
                          {formatDhakaDateTime(h.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </PortalShell>
  );
}

export default function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; paymentStatus?: string; q?: string }>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminBookingsContent searchParams={searchParams} />
    </Suspense>
  );
}
