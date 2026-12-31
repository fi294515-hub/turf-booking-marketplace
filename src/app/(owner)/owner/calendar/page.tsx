import { Ban, CalendarDays } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getOwnerNavItems } from "@/components/features/owner/owner-nav";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import {
  BOOKING_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  ROLE_DASHBOARD_ROUTES,
} from "@/lib/config/constants";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime, getDhakaDateKey } from "@/lib/utils/datetime";
import { getCurrentUserContext } from "@/services/auth-context.service";
import {
  getOwnerBookingCalendar,
  getOwnerOverviewMetrics,
} from "@/services/owner-dashboard.service";

export const metadata: Metadata = {
  title: "Owner — Booking Calendar",
};

async function OwnerCalendarContent({
  searchParams,
}: {
  searchParams: Promise<{ turfId?: string; fromDate?: string; days?: string }>;
}) {
  const [params, user] = await Promise.all([
    searchParams,
    getCurrentUserContext(),
  ]);

  if (!user) redirect("/owner-login?next=/owner/calendar");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "owner") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const fromDate =
    params.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate)
      ? params.fromDate
      : getDhakaDateKey();
  const days = Math.min(31, Math.max(1, Number(params.days) || 7));

  const [calendar, metrics] = await Promise.all([
    getOwnerBookingCalendar({
      turfId: params.turfId,
      fromDate,
      days,
    }),
    getOwnerOverviewMetrics(),
  ]);

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems(
        "/owner/calendar",
        metrics.unreadNotificationsCount,
      )}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Booking &amp; Maintenance Calendar
            </h1>
            <p className="text-sm text-slate-600">
              Showing {calendar.fromDate} through {calendar.toDate} (Asia/Dhaka).
            </p>
          </div>
          <Link
            href="/owner/turfs"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            Add Blocked Period
          </Link>
        </div>

        <form
          method="get"
          action="/owner/calendar"
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-4"
        >
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700" htmlFor="cal-turf">
              Turf
            </label>
            <select
              id="cal-turf"
              name="turfId"
              defaultValue={params.turfId ?? ""}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="">All Assigned Turfs</option>
              {calendar.turfs.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700" htmlFor="cal-date">
              Start date
            </label>
            <input
              id="cal-date"
              name="fromDate"
              type="date"
              defaultValue={fromDate}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700" htmlFor="cal-days">
              Range
            </label>
            <select
              id="cal-days"
              name="days"
              defaultValue={String(days)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="1">1 day</option>
              <option value="7">7 days</option>
              <option value="14">14 days</option>
              <option value="30">30 days</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              className="h-[34px] w-full rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              Apply Filter
            </button>
          </div>
        </form>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <CalendarDays
                className="h-4 w-4 text-emerald-700"
                aria-hidden="true"
              />
              Scheduled Reservations ({calendar.bookings.length})
            </h2>

            {calendar.bookings.length === 0 ? (
              <p className="text-sm text-slate-500">
                No reservations scheduled in this window.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {calendar.bookings.map((b) => (
                  <li key={b.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">
                        {b.bookingReference}
                      </span>
                      <div className="flex gap-1.5">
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
                          {PAYMENT_STATUS_LABELS[b.paymentStatus]}
                        </Badge>
                      </div>
                    </div>
                    <p className="font-medium text-slate-800">{b.turfName}</p>
                    <p className="text-slate-600">
                      {formatDhakaDateTime(b.slotStart)} →{" "}
                      {formatDhakaDateTime(b.slotEnd, {
                        year: undefined,
                        month: undefined,
                        day: undefined,
                      })}{" "}
                      ·{" "}
                      <strong>
                        {formatBdtFromPaisa(
                          parseNumericStringToPaisa(
                            b.priceSnapshotBdt.toFixed(2),
                          ),
                        )}
                      </strong>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Ban className="h-4 w-4 text-amber-700" aria-hidden="true" />
              Blocked &amp; Maintenance Periods ({calendar.blockedPeriods.length})
            </h2>

            {calendar.blockedPeriods.length === 0 ? (
              <p className="text-sm text-slate-500">
                No blocked or maintenance periods in this window.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {calendar.blockedPeriods.map((bp) => (
                  <li key={bp.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {bp.turfName}
                      </span>
                      <Badge variant="warning">{bp.blockType}</Badge>
                    </div>
                    <p className="text-slate-700">{bp.reason}</p>
                    <p className="text-slate-500">
                      {formatDhakaDateTime(bp.startsAt)} →{" "}
                      {formatDhakaDateTime(bp.endsAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </PortalShell>
  );
}

export default function OwnerCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ turfId?: string; fromDate?: string; days?: string }>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <OwnerCalendarContent searchParams={searchParams} />
    </Suspense>
  );
}
