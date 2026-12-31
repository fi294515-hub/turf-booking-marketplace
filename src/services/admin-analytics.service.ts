import "server-only";

import { BUSINESS_TIMEZONE } from "@/lib/config/constants";
import { mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { buildCsvDocument } from "@/lib/utils/csv";
import { parseNumericStringToPaisa } from "@/lib/utils/currency";
import {
  getDhakaDateKey,
  getDhakaDayUtcBounds,
} from "@/lib/utils/datetime";
import {
  ANALYTICS_DATE_BASIS_LABELS,
  ANALYTICS_PRESET_LABELS,
  type AnalyticsDateBasis,
  type AnalyticsExportSection,
  type AnalyticsPreset,
  type AnalyticsQueryInput,
} from "@/lib/validators/analytics";
import { requireRole } from "@/services/auth-context.service";
import { runBookingExpirationSweep } from "@/services/booking.service";
import type { BookingStatus, PaymentStatus } from "@/types/domain";

export interface AnalyticsRangeMeta {
  preset: AnalyticsPreset;
  presetLabel: string;
  basis: AnalyticsDateBasis;
  basisLabel: string;
  fromDate: string;
  toDate: string;
  startUtc: string;
  endExclusiveUtc: string;
}

export interface TodayLivePulse {
  todayDhakaDate: string;
  bookingsCreatedToday: number;
  confirmedCreatedToday: number;
  sessionsScheduledToday: number;
  confirmedSessionsToday: number;
  paymentsVerifiedTodayCount: number;
  paymentsVerifiedTodayPaisa: number;
  bookingsCompletedToday: number;
  commissionGeneratedTodayPaisa: number;
}

export interface StatusCountsBreakdown {
  totalBookings: number;
  pendingOwnerApproval: number;
  acceptedAwaitingPayment: number;
  paymentVerificationPending: number;
  confirmed: number;
  completed: number;
  rejected: number;
  expired: number;
  cancellationRequested: number;
  cancelled: number;
  disputed: number;
  noShow: number;
}

export interface TurfAnalyticsRow {
  turfId: string;
  turfName: string;
  area: string;
  city: string;
  totalCount: number;
  confirmedCount: number;
  completedCount: number;
  confirmedValuePaisa: number;
}

export interface OwnerAnalyticsRow {
  ownerId: string;
  ownerName: string;
  businessName: string;
  totalCount: number;
  confirmedCount: number;
  completedCount: number;
  confirmedValuePaisa: number;
}

export interface AreaAnalyticsRow {
  area: string;
  city: string;
  totalCount: number;
  confirmedCount: number;
  confirmedValuePaisa: number;
}

export interface PeakHourRow {
  hour: number;
  label: string;
  totalCount: number;
  confirmedCount: number;
}

export interface DailyTrendRow {
  date: string;
  totalCount: number;
  confirmedCount: number;
  confirmedValuePaisa: number;
}

export interface AdminAnalyticsReport {
  generatedAtUtc: string;
  range: AnalyticsRangeMeta;
  todayPulse: TodayLivePulse;
  statusCounts: StatusCountsBreakdown;
  financials: {
    totalBookingRequestsValuePaisa: number;
    confirmedBookingValuePaisa: number;
    verifiedPaymentsCount: number;
    verifiedPaymentsPaisa: number;
    unverifiedPaymentsCount: number;
    unverifiedPaymentsPaisa: number;
    rejectedPaymentsCount: number;
    commissionGeneratedPaisa: number;
    commissionAdjustmentsPaisa: number;
    commissionSettledPaisa: number;
  };
  byTurf: TurfAnalyticsRow[];
  byOwner: OwnerAnalyticsRow[];
  byArea: AreaAnalyticsRow[];
  peakHours: PeakHourRow[];
  dailyTrend: DailyTrendRow[];
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const dt = new Date(`${dateKey}T00:00:00+06:00`);
  dt.setTime(dt.getTime() + deltaDays * 24 * 60 * 60 * 1000);
  return getDhakaDateKey(dt);
}

function getDhakaHour(isoTimestamp: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TIMEZONE,
    hour: "2-digit",
    hour12: false,
  }).formatToParts(new Date(isoTimestamp));
  const raw = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  return raw === 24 ? 0 : Math.max(0, Math.min(23, raw));
}

function formatHourLabel(hour: number): string {
  const suffix = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(h12).padStart(2, "0")}:00 ${suffix}`;
}

function toPaisa(val: number): number {
  return parseNumericStringToPaisa(Number(val).toFixed(2));
}

export function resolveDhakaAnalyticsRange(
  input: AnalyticsQueryInput,
): AnalyticsRangeMeta {
  const todayKey = getDhakaDateKey();
  let fromDate = todayKey;
  let toDate = todayKey;

  switch (input.preset) {
    case "today":
      fromDate = todayKey;
      toDate = todayKey;
      break;
    case "yesterday": {
      const y = addDaysToDateKey(todayKey, -1);
      fromDate = y;
      toDate = y;
      break;
    }
    case "last_7_days":
      fromDate = addDaysToDateKey(todayKey, -6);
      toDate = todayKey;
      break;
    case "last_30_days":
      fromDate = addDaysToDateKey(todayKey, -29);
      toDate = todayKey;
      break;
    case "this_month":
      fromDate = `${todayKey.slice(0, 7)}-01`;
      toDate = todayKey;
      break;
    case "previous_month": {
      const [yStr, mStr] = todayKey.split("-");
      let year = Number(yStr);
      let month = Number(mStr) - 1;
      if (month === 0) {
        month = 12;
        year -= 1;
      }
      const firstOfPrev = `${year}-${String(month).padStart(2, "0")}-01`;
      const firstOfCurrent = `${todayKey.slice(0, 7)}-01`;
      fromDate = firstOfPrev;
      toDate = addDaysToDateKey(firstOfCurrent, -1);
      break;
    }
    case "custom":
      fromDate = input.from ?? todayKey;
      toDate = input.to ?? todayKey;
      break;
  }

  const startBounds = getDhakaDayUtcBounds(fromDate);
  const endBounds = getDhakaDayUtcBounds(toDate);

  return {
    preset: input.preset,
    presetLabel: ANALYTICS_PRESET_LABELS[input.preset],
    basis: input.basis,
    basisLabel: ANALYTICS_DATE_BASIS_LABELS[input.basis],
    fromDate,
    toDate,
    startUtc: startBounds.startUtc,
    endExclusiveUtc: endBounds.endExclusiveUtc,
  };
}

interface AnalyticsBookingRow {
  id: string;
  turf_id: string;
  owner_id: string;
  session_date: string;
  slot_start: string;
  status: BookingStatus;
  payment_status: PaymentStatus;
  price_snapshot_bdt: number;
  created_at: string;
  payment_verified_at: string | null;
  completed_at: string | null;
  turf: { name: string; area: string; city: string } | null;
  owner: {
    full_name: string;
    owner_profiles:
      | { business_name: string }
      | { business_name: string }[]
      | null;
  } | null;
}

export async function getAdminAnalyticsReport(
  query: AnalyticsQueryInput,
): Promise<AdminAnalyticsReport> {
  await requireRole(["admin"]);
  await runBookingExpirationSweep().catch(() => {});

  const adminClient = createSupabaseAdminClient();
  const range = resolveDhakaAnalyticsRange(query);

  const todayKey = getDhakaDateKey();
  const todayBounds = getDhakaDayUtcBounds(todayKey);

  // Build filtered bookings query strictly according to selected date basis
  let rangeBookingsQuery = adminClient
    .from("bookings")
    .select(
      `
      id, turf_id, owner_id, session_date, slot_start, status, payment_status,
      price_snapshot_bdt, created_at, payment_verified_at, completed_at,
      turf:turfs!bookings_turf_id_fkey ( name, area, city ),
      owner:users!bookings_owner_id_fkey (
        full_name,
        owner_profiles!owner_profiles_user_id_fkey ( business_name )
      )
    `,
    )
    .limit(5000);

  if (range.basis === "session_date") {
    rangeBookingsQuery = rangeBookingsQuery
      .gte("session_date", range.fromDate)
      .lte("session_date", range.toDate);
  } else if (range.basis === "payment_verified_at") {
    rangeBookingsQuery = rangeBookingsQuery
      .not("payment_verified_at", "is", null)
      .gte("payment_verified_at", range.startUtc)
      .lt("payment_verified_at", range.endExclusiveUtc);
  } else if (range.basis === "completed_at") {
    rangeBookingsQuery = rangeBookingsQuery
      .not("completed_at", "is", null)
      .gte("completed_at", range.startUtc)
      .lt("completed_at", range.endExclusiveUtc);
  } else {
    rangeBookingsQuery = rangeBookingsQuery
      .gte("created_at", range.startUtc)
      .lt("created_at", range.endExclusiveUtc);
  }

  const [
    rangeBookingsRes,
    rangePaymentsRes,
    rangeLedgerRes,
    todayCreatedRes,
    todaySessionsRes,
    todayVerifiedPaymentsRes,
    todayCompletedRes,
    todayCommissionRes,
  ] = await Promise.all([
    rangeBookingsQuery,
    // Payments activity in range (created or verified)
    adminClient
      .from("customer_payments")
      .select("id, amount_bdt, status, created_at, verified_at")
      .or(
        `and(created_at.gte.${range.startUtc},created_at.lt.${range.endExclusiveUtc}),and(verified_at.gte.${range.startUtc},verified_at.lt.${range.endExclusiveUtc})`,
      )
      .limit(5000),
    // Commission ledger entries created in range
    adminClient
      .from("commission_ledger")
      .select("entry_type, commission_amount_bdt, created_at")
      .gte("created_at", range.startUtc)
      .lt("created_at", range.endExclusiveUtc)
      .limit(5000),
    // Today pulse 1: Created today in Dhaka
    adminClient
      .from("bookings")
      .select("status")
      .gte("created_at", todayBounds.startUtc)
      .lt("created_at", todayBounds.endExclusiveUtc)
      .limit(5000),
    // Today pulse 2: Sessions scheduled today in Dhaka
    adminClient
      .from("bookings")
      .select("status")
      .eq("session_date", todayKey)
      .limit(5000),
    // Today pulse 3: Payments verified today in Dhaka
    adminClient
      .from("customer_payments")
      .select("amount_bdt, status")
      .in("status", ["verified", "cash_received"])
      .gte("verified_at", todayBounds.startUtc)
      .lt("verified_at", todayBounds.endExclusiveUtc)
      .limit(5000),
    // Today pulse 4: Bookings completed today in Dhaka
    adminClient
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .gte("completed_at", todayBounds.startUtc)
      .lt("completed_at", todayBounds.endExclusiveUtc),
    // Today pulse 5: Commission accrued today in Dhaka
    adminClient
      .from("commission_ledger")
      .select("commission_amount_bdt")
      .eq("entry_type", "accrual")
      .gte("created_at", todayBounds.startUtc)
      .lt("created_at", todayBounds.endExclusiveUtc)
      .limit(5000),
  ]);

  for (const res of [
    rangeBookingsRes,
    rangePaymentsRes,
    rangeLedgerRes,
    todayCreatedRes,
    todaySessionsRes,
    todayVerifiedPaymentsRes,
    todayCompletedRes,
    todayCommissionRes,
  ]) {
    if (res.error) throw mapPostgresError(res.error);
  }

  // 1. Today's Live Pulse (strict separation of creation vs session vs verification vs completion)
  const todayCreatedRows = todayCreatedRes.data ?? [];
  const todaySessionRows = todaySessionsRes.data ?? [];
  const todayVerifiedPayRows = todayVerifiedPaymentsRes.data ?? [];
  const todayCommRows = todayCommissionRes.data ?? [];

  const activeSessionStatuses = new Set<string>([
    "pending_owner_approval",
    "accepted_awaiting_payment",
    "payment_verification_pending",
    "confirmed",
    "completed",
    "cancellation_requested",
    "disputed",
  ]);

  const todayPulse: TodayLivePulse = {
    todayDhakaDate: todayKey,
    bookingsCreatedToday: todayCreatedRows.length,
    confirmedCreatedToday: todayCreatedRows.filter(
      (r) => r.status === "confirmed" || r.status === "completed",
    ).length,
    sessionsScheduledToday: todaySessionRows.filter((r) =>
      activeSessionStatuses.has(r.status),
    ).length,
    confirmedSessionsToday: todaySessionRows.filter(
      (r) => r.status === "confirmed" || r.status === "completed",
    ).length,
    paymentsVerifiedTodayCount: todayVerifiedPayRows.length,
    paymentsVerifiedTodayPaisa: todayVerifiedPayRows.reduce(
      (sum, p) => sum + toPaisa(Number(p.amount_bdt)),
      0,
    ),
    bookingsCompletedToday: todayCompletedRes.count ?? 0,
    commissionGeneratedTodayPaisa: todayCommRows.reduce(
      (sum, c) => sum + toPaisa(Number(c.commission_amount_bdt)),
      0,
    ),
  };

  // 2. Range aggregations
  const bookings = (rangeBookingsRes.data ?? []) as unknown as AnalyticsBookingRow[];

  const statusCounts: StatusCountsBreakdown = {
    totalBookings: bookings.length,
    pendingOwnerApproval: 0,
    acceptedAwaitingPayment: 0,
    paymentVerificationPending: 0,
    confirmed: 0,
    completed: 0,
    rejected: 0,
    expired: 0,
    cancellationRequested: 0,
    cancelled: 0,
    disputed: 0,
    noShow: 0,
  };

  let totalBookingRequestsValuePaisa = 0;
  let confirmedBookingValuePaisa = 0;

  const turfMap = new Map<string, TurfAnalyticsRow>();
  const ownerMap = new Map<string, OwnerAnalyticsRow>();
  const areaMap = new Map<string, AreaAnalyticsRow>();
  const peakHours: PeakHourRow[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: formatHourLabel(hour),
    totalCount: 0,
    confirmedCount: 0,
  }));
  const dayMap = new Map<string, DailyTrendRow>();

  // Pre-seed days for ranges <= 45 days so charts show honest zero-booking days too
  const rangeStartMs = new Date(`${range.fromDate}T00:00:00+06:00`).getTime();
  const rangeEndMs = new Date(`${range.toDate}T00:00:00+06:00`).getTime();
  const totalDaysInSpan =
    Math.round((rangeEndMs - rangeStartMs) / (24 * 60 * 60 * 1000)) + 1;
  if (totalDaysInSpan <= 45) {
    for (let i = 0; i < totalDaysInSpan; i++) {
      const dk = addDaysToDateKey(range.fromDate, i);
      dayMap.set(dk, {
        date: dk,
        totalCount: 0,
        confirmedCount: 0,
        confirmedValuePaisa: 0,
      });
    }
  }

  for (const b of bookings) {
    const pricePaisa = toPaisa(Number(b.price_snapshot_bdt));
    totalBookingRequestsValuePaisa += pricePaisa;

    const isConfirmedOrCompleted =
      b.status === "confirmed" || b.status === "completed";
    if (isConfirmedOrCompleted) {
      confirmedBookingValuePaisa += pricePaisa;
    }

    switch (b.status) {
      case "pending_owner_approval":
        statusCounts.pendingOwnerApproval += 1;
        break;
      case "accepted_awaiting_payment":
        statusCounts.acceptedAwaitingPayment += 1;
        break;
      case "payment_verification_pending":
        statusCounts.paymentVerificationPending += 1;
        break;
      case "confirmed":
        statusCounts.confirmed += 1;
        break;
      case "completed":
        statusCounts.completed += 1;
        break;
      case "rejected":
        statusCounts.rejected += 1;
        break;
      case "expired":
        statusCounts.expired += 1;
        break;
      case "cancellation_requested":
        statusCounts.cancellationRequested += 1;
        break;
      case "cancelled":
        statusCounts.cancelled += 1;
        break;
      case "disputed":
        statusCounts.disputed += 1;
        break;
      case "no_show":
        statusCounts.noShow += 1;
        break;
    }

    // Turf-wise
    const turfName = b.turf?.name ?? "Turf";
    const turfArea = b.turf?.area ?? "Unknown";
    const turfCity = b.turf?.city ?? "Dhaka";
    const existingTurf = turfMap.get(b.turf_id) ?? {
      turfId: b.turf_id,
      turfName,
      area: turfArea,
      city: turfCity,
      totalCount: 0,
      confirmedCount: 0,
      completedCount: 0,
      confirmedValuePaisa: 0,
    };
    existingTurf.totalCount += 1;
    if (b.status === "confirmed") existingTurf.confirmedCount += 1;
    if (b.status === "completed") existingTurf.completedCount += 1;
    if (isConfirmedOrCompleted) existingTurf.confirmedValuePaisa += pricePaisa;
    turfMap.set(b.turf_id, existingTurf);

    // Owner-wise
    const rawOp = b.owner?.owner_profiles;
    const op = Array.isArray(rawOp) ? rawOp[0] : rawOp;
    const ownerName = b.owner?.full_name ?? "Owner";
    const businessName = op?.business_name ?? ownerName;
    const existingOwner = ownerMap.get(b.owner_id) ?? {
      ownerId: b.owner_id,
      ownerName,
      businessName,
      totalCount: 0,
      confirmedCount: 0,
      completedCount: 0,
      confirmedValuePaisa: 0,
    };
    existingOwner.totalCount += 1;
    if (b.status === "confirmed") existingOwner.confirmedCount += 1;
    if (b.status === "completed") existingOwner.completedCount += 1;
    if (isConfirmedOrCompleted) existingOwner.confirmedValuePaisa += pricePaisa;
    ownerMap.set(b.owner_id, existingOwner);

    // Area-wise
    const areaKey = `${turfArea}::${turfCity}`;
    const existingArea = areaMap.get(areaKey) ?? {
      area: turfArea,
      city: turfCity,
      totalCount: 0,
      confirmedCount: 0,
      confirmedValuePaisa: 0,
    };
    existingArea.totalCount += 1;
    if (isConfirmedOrCompleted) {
      existingArea.confirmedCount += 1;
      existingArea.confirmedValuePaisa += pricePaisa;
    }
    areaMap.set(areaKey, existingArea);

    // Peak booking hour (Dhaka hour of scheduled slot_start)
    const hr = getDhakaHour(b.slot_start);
    peakHours[hr].totalCount += 1;
    if (isConfirmedOrCompleted) {
      peakHours[hr].confirmedCount += 1;
    }

    // Daily trend bucket according to active basis
    const bucketDate =
      range.basis === "session_date"
        ? b.session_date
        : range.basis === "payment_verified_at" && b.payment_verified_at
          ? getDhakaDateKey(b.payment_verified_at)
          : range.basis === "completed_at" && b.completed_at
            ? getDhakaDateKey(b.completed_at)
            : getDhakaDateKey(b.created_at);

    const existingDay = dayMap.get(bucketDate) ?? {
      date: bucketDate,
      totalCount: 0,
      confirmedCount: 0,
      confirmedValuePaisa: 0,
    };
    existingDay.totalCount += 1;
    if (isConfirmedOrCompleted) {
      existingDay.confirmedCount += 1;
      existingDay.confirmedValuePaisa += pricePaisa;
    }
    dayMap.set(bucketDate, existingDay);
  }

  // Payments aggregation (strictly separating verified vs unverified!)
  let verifiedPaymentsCount = 0;
  let verifiedPaymentsPaisa = 0;
  let unverifiedPaymentsCount = 0;
  let unverifiedPaymentsPaisa = 0;
  let rejectedPaymentsCount = 0;

  for (const p of rangePaymentsRes.data ?? []) {
    const amt = toPaisa(Number(p.amount_bdt));
    if (p.status === "verified" || p.status === "cash_received") {
      // Only count verified payments whose verification timestamp falls in range
      if (
        p.verified_at &&
        p.verified_at >= range.startUtc &&
        p.verified_at < range.endExclusiveUtc
      ) {
        verifiedPaymentsCount += 1;
        verifiedPaymentsPaisa += amt;
      }
    } else if (
      p.status === "verification_pending" ||
      p.status === "evidence_submitted" ||
      p.status === "cash_pending"
    ) {
      if (p.created_at >= range.startUtc && p.created_at < range.endExclusiveUtc) {
        unverifiedPaymentsCount += 1;
        unverifiedPaymentsPaisa += amt;
      }
    } else if (p.status === "rejected") {
      if (p.created_at >= range.startUtc && p.created_at < range.endExclusiveUtc) {
        rejectedPaymentsCount += 1;
      }
    }
  }

  // Commission ledger aggregation in range
  let commissionGeneratedPaisa = 0;
  let commissionAdjustmentsPaisa = 0;
  let commissionSettledPaisa = 0;

  for (const c of rangeLedgerRes.data ?? []) {
    const amt = toPaisa(Number(c.commission_amount_bdt));
    if (c.entry_type === "accrual") {
      commissionGeneratedPaisa += amt;
    } else if (c.entry_type === "adjustment" || c.entry_type === "reversal") {
      commissionAdjustmentsPaisa += amt;
    } else if (c.entry_type === "settlement") {
      commissionSettledPaisa += Math.abs(amt);
    }
  }

  const byTurf = Array.from(turfMap.values()).sort(
    (a, b) =>
      b.totalCount - a.totalCount || b.confirmedValuePaisa - a.confirmedValuePaisa,
  );
  const byOwner = Array.from(ownerMap.values()).sort(
    (a, b) =>
      b.totalCount - a.totalCount || b.confirmedValuePaisa - a.confirmedValuePaisa,
  );
  const byArea = Array.from(areaMap.values()).sort(
    (a, b) =>
      b.totalCount - a.totalCount || b.confirmedValuePaisa - a.confirmedValuePaisa,
  );
  const dailyTrend = Array.from(dayMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  return {
    generatedAtUtc: new Date().toISOString(),
    range,
    todayPulse,
    statusCounts,
    financials: {
      totalBookingRequestsValuePaisa,
      confirmedBookingValuePaisa,
      verifiedPaymentsCount,
      verifiedPaymentsPaisa,
      unverifiedPaymentsCount,
      unverifiedPaymentsPaisa,
      rejectedPaymentsCount,
      commissionGeneratedPaisa,
      commissionAdjustmentsPaisa,
      commissionSettledPaisa,
    },
    byTurf,
    byOwner,
    byArea,
    peakHours,
    dailyTrend,
  };
}

export async function exportAdminAnalyticsCsv(
  query: AnalyticsQueryInput,
  section: AnalyticsExportSection,
): Promise<{ filename: string; csv: string }> {
  const report = await getAdminAnalyticsReport(query);
  const tag = `${report.range.fromDate}_to_${report.range.toDate}_${report.range.basis}`;

  if (section === "turfs") {
    const csv = buildCsvDocument(
      [
        "Turf Name",
        "Area",
        "City",
        "Total Requests",
        "Confirmed",
        "Completed",
        "Confirmed Value (BDT)",
      ],
      report.byTurf.map((t) => [
        t.turfName,
        t.area,
        t.city,
        t.totalCount,
        t.confirmedCount,
        t.completedCount,
        (t.confirmedValuePaisa / 100).toFixed(2),
      ]),
    );
    return { filename: `turfbd-analytics-turfs-${tag}.csv`, csv };
  }

  if (section === "owners") {
    const csv = buildCsvDocument(
      [
        "Business Name",
        "Owner Name",
        "Total Requests",
        "Confirmed",
        "Completed",
        "Confirmed Value (BDT)",
      ],
      report.byOwner.map((o) => [
        o.businessName,
        o.ownerName,
        o.totalCount,
        o.confirmedCount,
        o.completedCount,
        (o.confirmedValuePaisa / 100).toFixed(2),
      ]),
    );
    return { filename: `turfbd-analytics-owners-${tag}.csv`, csv };
  }

  if (section === "areas") {
    const csv = buildCsvDocument(
      ["Area", "City", "Total Requests", "Confirmed/Completed", "Confirmed Value (BDT)"],
      report.byArea.map((a) => [
        a.area,
        a.city,
        a.totalCount,
        a.confirmedCount,
        (a.confirmedValuePaisa / 100).toFixed(2),
      ]),
    );
    return { filename: `turfbd-analytics-areas-${tag}.csv`, csv };
  }

  if (section === "peak-hours") {
    const csv = buildCsvDocument(
      ["Dhaka Hour (0-23)", "Time Slot", "Total Requests", "Confirmed/Completed"],
      report.peakHours.map((h) => [
        h.hour,
        h.label,
        h.totalCount,
        h.confirmedCount,
      ]),
    );
    return { filename: `turfbd-analytics-peak-hours-${tag}.csv`, csv };
  }

  // Default: daily summary report
  const csv = buildCsvDocument(
    [
      "Date (Asia/Dhaka)",
      "Date Basis",
      "Total Requests",
      "Confirmed / Completed",
      "Confirmed Value (BDT)",
    ],
    report.dailyTrend.map((d) => [
      d.date,
      report.range.basisLabel,
      d.totalCount,
      d.confirmedCount,
      (d.confirmedValuePaisa / 100).toFixed(2),
    ]),
  );
  return { filename: `turfbd-analytics-summary-${tag}.csv`, csv };
}
