import { Ban, CalendarDays } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  OwnerCalendarSlotBlocker,
  OwnerCalendarUnblockButton,
} from "@/components/features/owner/owner-calendar-slot-blocker";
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
import { getUnreadNotificationCount } from "@/services/notification.service";
import { getOwnerBookingCalendar } from "@/services/owner-dashboard.service";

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

  const [calendar, unreadCount] = await Promise.all([
    getOwnerBookingCalendar({
      turfId: params.turfId,
      fromDate,
      days,
    }),
    getUnreadNotificationCount(),
  ]);

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems("/owner/calendar", unreadCount)}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-ink">
              Booking &amp; Maintenance Calendar
            </h1>
            <p className="text-sm text-muted">
              Showing {calendar.fromDate} through {calendar.toDate} (Asia/Dhaka).
            </p>
          </div>
          <Link
            href="/owner/turfs"
            className="rounded-lg border border-control bg-paper px-3.5 py-2 text-xs font-semibold text-ink hover:bg-paper"
          >
            Add Blocked Period
          </Link>
        </div>

        <form
          method="get"
          action="/owner/calendar"
          className="grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs sm:grid-cols-4"
        >
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted" htmlFor="cal-turf">
              Turf
            </label>
            <select
              id="cal-turf"
              name="turfId"
              defaultValue={params.turfId ?? ""}
              className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-xs"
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
            <label className="text-xs font-semibold text-muted" htmlFor="cal-date">
              Start date
            </label>
            <input
              id="cal-date"
              name="fromDate"
              type="date"
              defaultValue={fromDate}
              className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted" htmlFor="cal-days">
              Range
            </label>
            <select
              id="cal-days"
              name="days"
              defaultValue={String(days)}
              className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-xs"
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
              className="h-[34px] w-full rounded-lg bg-violet px-4 text-xs font-semibold text-white hover:bg-violet-hover cursor-pointer"
            >
              Apply Filter
            </button>
          </div>
        </form>

        <OwnerCalendarSlotBlocker
          turfs={calendar.turfs}
          initialTurfId={params.turfId}
          initialDate={fromDate}
          blockedPeriods={calendar.blockedPeriods}
        />

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-line bg-surface p-5 shadow-xs space-y-4">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <CalendarDays
                className="h-4 w-4 text-lime"
                aria-hidden="true"
              />
              Scheduled Reservations ({calendar.bookings.length})
            </h2>

            {calendar.bookings.length === 0 ? (
              <p className="text-sm text-muted">
                No reservations scheduled in this window.
              </p>
            ) : (
              <ul className="divide-y divide-line/70">
                {calendar.bookings.map((b) => (
                  <li key={b.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-ink">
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
                    <p className="font-medium text-ink">{b.turfName}</p>
                    <p className="text-muted">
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

          <section className="rounded-xl border border-line bg-surface p-5 shadow-xs space-y-4">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Ban className="h-4 w-4 text-amber-300" aria-hidden="true" />
              Blocked &amp; Maintenance Periods ({calendar.blockedPeriods.length})
            </h2>

            {calendar.blockedPeriods.length === 0 ? (
              <p className="text-sm text-muted">
                No blocked or maintenance periods in this window.
              </p>
            ) : (
              <ul className="divide-y divide-line/70">
                {calendar.blockedPeriods.map((bp) => (
                  <li key={bp.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {bp.turfName}
                      </span>
                      <div className="flex items-center gap-2">
                        <Badge variant="warning">{bp.blockType}</Badge>
                        <OwnerCalendarUnblockButton
                          turfId={bp.turfId}
                          periodId={bp.id}
                        />
                      </div>
                    </div>
                    <p className="text-muted">{bp.reason}</p>
                    <p className="text-muted">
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
