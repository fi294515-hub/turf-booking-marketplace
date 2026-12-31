import "server-only";

import { mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { buildCsvDocument } from "@/lib/utils/csv";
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

function formatHourLabel(hour: number): string {
  const suffix = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(h12).padStart(2, "0")}:00 ${suffix}`;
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

interface SqlAnalyticsPayload {
  todayPulse: TodayLivePulse;
  statusCounts: StatusCountsBreakdown;
  financials: AdminAnalyticsReport["financials"];
  byTurf: TurfAnalyticsRow[];
  byOwner: OwnerAnalyticsRow[];
  byArea: AreaAnalyticsRow[];
  peakHours: { hour: number; totalCount: number; confirmedCount: number }[];
  dailyTrend: DailyTrendRow[];
}

/**
 * Computes live platform analytics via SQL-native PostgreSQL RPC
 * (`engine_admin_analytics_summary`) so aggregations never hit PostgREST's
 * 1,000-row response cap regardless of booking volume.
 */
export async function getAdminAnalyticsReport(
  query: AnalyticsQueryInput,
): Promise<AdminAnalyticsReport> {
  await requireRole(["admin"]);
  await runBookingExpirationSweep().catch(() => {});

  const adminClient = createSupabaseAdminClient();
  const range = resolveDhakaAnalyticsRange(query);

  const todayKey = getDhakaDateKey();
  const todayBounds = getDhakaDayUtcBounds(todayKey);

  const { data, error } = await adminClient.rpc(
    "engine_admin_analytics_summary",
    {
      p_basis: range.basis,
      p_from_date: range.fromDate,
      p_to_date: range.toDate,
      p_start_utc: range.startUtc,
      p_end_exclusive_utc: range.endExclusiveUtc,
      p_today_dhaka_date: todayKey,
      p_today_start_utc: todayBounds.startUtc,
      p_today_end_exclusive_utc: todayBounds.endExclusiveUtc,
    },
  );

  if (error) throw mapPostgresError(error);

  const raw = data as unknown as SqlAnalyticsPayload;

  // Fill zero-booking days cleanly for <= 45-day spans so charts stay continuous
  const dayMap = new Map<string, DailyTrendRow>();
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

  for (const row of raw.dailyTrend ?? []) {
    dayMap.set(row.date, {
      date: row.date,
      totalCount: Number(row.totalCount ?? 0),
      confirmedCount: Number(row.confirmedCount ?? 0),
      confirmedValuePaisa: Number(row.confirmedValuePaisa ?? 0),
    });
  }

  const dailyTrend = Array.from(dayMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  const peakHours: PeakHourRow[] = (raw.peakHours ?? []).map((h) => ({
    hour: Number(h.hour),
    label: formatHourLabel(Number(h.hour)),
    totalCount: Number(h.totalCount ?? 0),
    confirmedCount: Number(h.confirmedCount ?? 0),
  }));

  return {
    generatedAtUtc: new Date().toISOString(),
    range,
    todayPulse: {
      todayDhakaDate: raw.todayPulse.todayDhakaDate,
      bookingsCreatedToday: Number(raw.todayPulse.bookingsCreatedToday ?? 0),
      confirmedCreatedToday: Number(raw.todayPulse.confirmedCreatedToday ?? 0),
      sessionsScheduledToday: Number(raw.todayPulse.sessionsScheduledToday ?? 0),
      confirmedSessionsToday: Number(raw.todayPulse.confirmedSessionsToday ?? 0),
      paymentsVerifiedTodayCount: Number(
        raw.todayPulse.paymentsVerifiedTodayCount ?? 0,
      ),
      paymentsVerifiedTodayPaisa: Number(
        raw.todayPulse.paymentsVerifiedTodayPaisa ?? 0,
      ),
      bookingsCompletedToday: Number(raw.todayPulse.bookingsCompletedToday ?? 0),
      commissionGeneratedTodayPaisa: Number(
        raw.todayPulse.commissionGeneratedTodayPaisa ?? 0,
      ),
    },
    statusCounts: {
      totalBookings: Number(raw.statusCounts.totalBookings ?? 0),
      pendingOwnerApproval: Number(raw.statusCounts.pendingOwnerApproval ?? 0),
      acceptedAwaitingPayment: Number(
        raw.statusCounts.acceptedAwaitingPayment ?? 0,
      ),
      paymentVerificationPending: Number(
        raw.statusCounts.paymentVerificationPending ?? 0,
      ),
      confirmed: Number(raw.statusCounts.confirmed ?? 0),
      completed: Number(raw.statusCounts.completed ?? 0),
      rejected: Number(raw.statusCounts.rejected ?? 0),
      expired: Number(raw.statusCounts.expired ?? 0),
      cancellationRequested: Number(raw.statusCounts.cancellationRequested ?? 0),
      cancelled: Number(raw.statusCounts.cancelled ?? 0),
      disputed: Number(raw.statusCounts.disputed ?? 0),
      noShow: Number(raw.statusCounts.noShow ?? 0),
    },
    financials: {
      totalBookingRequestsValuePaisa: Number(
        raw.financials.totalBookingRequestsValuePaisa ?? 0,
      ),
      confirmedBookingValuePaisa: Number(
        raw.financials.confirmedBookingValuePaisa ?? 0,
      ),
      verifiedPaymentsCount: Number(raw.financials.verifiedPaymentsCount ?? 0),
      verifiedPaymentsPaisa: Number(raw.financials.verifiedPaymentsPaisa ?? 0),
      unverifiedPaymentsCount: Number(
        raw.financials.unverifiedPaymentsCount ?? 0,
      ),
      unverifiedPaymentsPaisa: Number(
        raw.financials.unverifiedPaymentsPaisa ?? 0,
      ),
      rejectedPaymentsCount: Number(raw.financials.rejectedPaymentsCount ?? 0),
      commissionGeneratedPaisa: Number(
        raw.financials.commissionGeneratedPaisa ?? 0,
      ),
      commissionAdjustmentsPaisa: Number(
        raw.financials.commissionAdjustmentsPaisa ?? 0,
      ),
      commissionSettledPaisa: Number(raw.financials.commissionSettledPaisa ?? 0),
    },
    byTurf: (raw.byTurf ?? []).map((t) => ({
      ...t,
      totalCount: Number(t.totalCount ?? 0),
      confirmedCount: Number(t.confirmedCount ?? 0),
      completedCount: Number(t.completedCount ?? 0),
      confirmedValuePaisa: Number(t.confirmedValuePaisa ?? 0),
    })),
    byOwner: (raw.byOwner ?? []).map((o) => ({
      ...o,
      totalCount: Number(o.totalCount ?? 0),
      confirmedCount: Number(o.confirmedCount ?? 0),
      completedCount: Number(o.completedCount ?? 0),
      confirmedValuePaisa: Number(o.confirmedValuePaisa ?? 0),
    })),
    byArea: (raw.byArea ?? []).map((a) => ({
      ...a,
      totalCount: Number(a.totalCount ?? 0),
      confirmedCount: Number(a.confirmedCount ?? 0),
      confirmedValuePaisa: Number(a.confirmedValuePaisa ?? 0),
    })),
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
      [
        "Area",
        "City",
        "Total Requests",
        "Confirmed/Completed",
        "Confirmed Value (BDT)",
      ],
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
