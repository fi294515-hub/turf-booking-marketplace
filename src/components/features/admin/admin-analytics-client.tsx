"use client";

import { Download, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatBdtFromPaisa } from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import {
  ANALYTICS_DATE_BASES,
  ANALYTICS_DATE_BASIS_LABELS,
  ANALYTICS_PRESETS,
  ANALYTICS_PRESET_LABELS,
  type AnalyticsDateBasis,
  type AnalyticsExportSection,
  type AnalyticsPreset,
} from "@/lib/validators/analytics";
import type { AdminAnalyticsReport } from "@/services/admin-analytics.service";

interface AdminAnalyticsClientProps {
  initialReport: AdminAnalyticsReport;
}

export function AdminAnalyticsClient({
  initialReport,
}: AdminAnalyticsClientProps) {
  const [report, setReport] = useState<AdminAnalyticsReport>(initialReport);
  const [preset, setPreset] = useState<AnalyticsPreset>(
    initialReport.range.preset,
  );
  const [basis, setBasis] = useState<AnalyticsDateBasis>(
    initialReport.range.basis,
  );
  const [customFrom, setCustomFrom] = useState<string>(
    initialReport.range.fromDate,
  );
  const [customTo, setCustomTo] = useState<string>(initialReport.range.toDate);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [breakdownTab, setBreakdownTab] = useState<"turfs" | "owners" | "areas">(
    "turfs",
  );

  const buildQueryString = useCallback(
    (
      nextPreset: AnalyticsPreset,
      nextBasis: AnalyticsDateBasis,
      nextFrom: string,
      nextTo: string,
      section?: AnalyticsExportSection,
    ) => {
      const params = new URLSearchParams();
      params.set("preset", nextPreset);
      params.set("basis", nextBasis);
      if (nextPreset === "custom") {
        params.set("from", nextFrom);
        params.set("to", nextTo);
      }
      if (section) {
        params.set("section", section);
      }
      return params.toString();
    },
    [],
  );

  const fetchReport = useCallback(
    async (
      nextPreset: AnalyticsPreset,
      nextBasis: AnalyticsDateBasis,
      nextFrom: string,
      nextTo: string,
    ) => {
      setLoading(true);
      setError(null);
      try {
        const qs = buildQueryString(nextPreset, nextBasis, nextFrom, nextTo);
        const res = await fetch(`/api/admin/analytics?${qs}`, {
          cache: "no-store",
        });
        const payload = (await res.json()) as {
          data?: AdminAnalyticsReport;
          error?: { message?: string };
        };
        if (!res.ok || !payload.data) {
          setError(
            payload.error?.message ?? "Failed to load live analytics data.",
          );
          return;
        }
        setReport(payload.data);
      } catch {
        setError("Network error while refreshing analytics.");
      } finally {
        setLoading(false);
      }
    },
    [buildQueryString],
  );

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void fetchReport(preset, basis, customFrom, customTo);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, preset, basis, customFrom, customTo, fetchReport]);

  function handlePresetClick(nextPreset: AnalyticsPreset) {
    setPreset(nextPreset);
    if (nextPreset !== "custom") {
      void fetchReport(nextPreset, basis, customFrom, customTo);
    }
  }

  function handleBasisChange(nextBasis: AnalyticsDateBasis) {
    setBasis(nextBasis);
    void fetchReport(preset, nextBasis, customFrom, customTo);
  }

  function handleApplyCustom() {
    if (!customFrom || !customTo) {
      setError("Select both start and end dates for a custom range.");
      return;
    }
    if (customFrom > customTo) {
      setError("Start date must be on or before end date.");
      return;
    }
    void fetchReport("custom", basis, customFrom, customTo);
  }

  const maxPeakCount = Math.max(
    1,
    ...report.peakHours.map((h) => h.totalCount),
  );
  const maxDailyCount = Math.max(
    1,
    ...report.dailyTrend.map((d) => d.totalCount),
  );
  const visiblePeakHours = report.peakHours.filter(
    (h) => (h.hour >= 6 && h.hour <= 23) || h.totalCount > 0,
  );

  const exportUrl = (section: AnalyticsExportSection) =>
    `/api/admin/analytics/export?${buildQueryString(
      report.range.preset,
      report.range.basis,
      report.range.fromDate,
      report.range.toDate,
      section,
    )}`;

  return (
    <div className="space-y-6">
      {/* Today's Live Pulse (strictly separates creation date vs session date vs verification vs completion) */}
      <section
        aria-label="Today's Live Dhaka Pulse"
        className="rounded-xl border border-lime/35 bg-lime/8 p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-ink">
                Today&apos;s Live Pulse — {report.todayPulse.todayDhakaDate}{" "}
                (Asia/Dhaka)
              </h2>
              <Badge variant="success">Live DB Aggregation</Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted">
              Booking creation date, scheduled session date, payment
              verification date, and completion date are strictly separated.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-muted">
              Last updated:{" "}
              <strong>{formatDhakaDateTime(report.generatedAtUtc)}</strong>
            </span>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-control bg-paper px-2.5 py-1.5 text-xs font-medium text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-control text-lime"
              />
              Auto-refresh (30s)
            </label>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={loading}
              onClick={() =>
                void fetchReport(preset, basis, customFrom, customTo)
              }
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              {loading ? "Refreshing..." : "Refresh"}
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-lg border border-lime/35 bg-surface p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Created Today
            </p>
            <p className="mt-1 text-2xl font-bold text-ink">
              {report.todayPulse.bookingsCreatedToday}
            </p>
            <p className="text-[11px] text-lime">
              {report.todayPulse.confirmedCreatedToday} confirmed/completed
            </p>
          </div>

          <div className="rounded-lg border border-line bg-surface p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Sessions Today
            </p>
            <p className="mt-1 text-2xl font-bold text-ink">
              {report.todayPulse.sessionsScheduledToday}
            </p>
            <p className="text-[11px] text-muted">
              {report.todayPulse.confirmedSessionsToday} confirmed (any creation
              day)
            </p>
          </div>

          <div className="rounded-lg border border-line bg-surface p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Verified Payments Today
            </p>
            <p className="mt-1 text-2xl font-bold text-lime">
              {formatBdtFromPaisa(report.todayPulse.paymentsVerifiedTodayPaisa)}
            </p>
            <p className="text-[11px] text-muted">
              {report.todayPulse.paymentsVerifiedTodayCount} verified receipt(s)
            </p>
          </div>

          <div className="rounded-lg border border-line bg-surface p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Completed Today
            </p>
            <p className="mt-1 text-2xl font-bold text-ink">
              {report.todayPulse.bookingsCompletedToday}
            </p>
            <p className="text-[11px] text-muted">Sessions marked done</p>
          </div>

          <div className="rounded-lg border border-line bg-surface p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
              Commission Today
            </p>
            <p className="mt-1 text-2xl font-bold text-lime">
              {formatBdtFromPaisa(
                report.todayPulse.commissionGeneratedTodayPaisa,
              )}
            </p>
            <p className="text-[11px] text-muted">Immutable accruals</p>
          </div>
        </div>
      </section>

      {error && (
        <Alert variant="error" title="Analytics Refresh Error">
          {error}
        </Alert>
      )}

      {/* Filter & Export Controls */}
      <section className="rounded-xl border border-line bg-surface p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {ANALYTICS_PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handlePresetClick(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  preset === p
                    ? "bg-violet text-white"
                    : "bg-raised text-muted hover:bg-raised"
                }`}
              >
                {ANALYTICS_PRESET_LABELS[p]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="analytics-basis"
              className="text-xs font-semibold text-muted"
            >
              Date Basis:
            </label>
            <select
              id="analytics-basis"
              value={basis}
              onChange={(e) =>
                handleBasisChange(e.target.value as AnalyticsDateBasis)
              }
              className="rounded-lg border border-control bg-paper px-3 py-1.5 text-xs font-medium text-ink focus:border-accent focus:outline-none"
            >
              {ANALYTICS_DATE_BASES.map((b) => (
                <option key={b} value={b}>
                  {ANALYTICS_DATE_BASIS_LABELS[b]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {preset === "custom" && (
          <div className="flex flex-wrap items-end gap-3 border-t border-line/70 pt-3">
            <div>
              <label
                htmlFor="analytics-from"
                className="mb-1 block text-xs font-medium text-muted"
              >
                From (Dhaka)
              </label>
              <input
                id="analytics-from"
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded-lg border border-control px-3 py-1.5 text-xs text-ink"
              />
            </div>
            <div>
              <label
                htmlFor="analytics-to"
                className="mb-1 block text-xs font-medium text-muted"
              >
                To (Dhaka)
              </label>
              <input
                id="analytics-to"
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded-lg border border-control px-3 py-1.5 text-xs text-ink"
              />
            </div>
            <Button
              type="button"
              size="sm"
              disabled={loading}
              onClick={handleApplyCustom}
            >
              Apply Custom Range
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 text-xs text-muted">
          <div>
            Active window:{" "}
            <strong className="text-ink">
              {report.range.fromDate} → {report.range.toDate}
            </strong>{" "}
            by <Badge variant="info">{report.range.basisLabel}</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-medium text-muted">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              CSV:
            </span>
            {(
              [
                ["summary", "Daily Summary"],
                ["turfs", "Turfs"],
                ["owners", "Owners"],
                ["areas", "Areas"],
                ["peak-hours", "Peak Hours"],
              ] as const
            ).map(([sec, label]) => (
              <a
                key={sec}
                href={exportUrl(sec)}
                className="rounded-md border border-control bg-paper px-2.5 py-1 text-[11px] font-semibold text-muted hover:bg-paper"
              >
                {label}
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Financial Summary Cards (Strict separation of verified vs unverified & requests vs confirmed) */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Gross Request Value
          </p>
          <p className="mt-1.5 text-2xl font-bold text-ink">
            {formatBdtFromPaisa(
              report.financials.totalBookingRequestsValuePaisa,
            )}
          </p>
          <p className="text-xs text-muted">
            {report.statusCounts.totalBookings} total booking record(s)
          </p>
        </div>

        <div className="rounded-xl border border-lime/35 bg-surface p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Confirmed Booking Value
          </p>
          <p className="mt-1.5 text-2xl font-bold text-lime">
            {formatBdtFromPaisa(report.financials.confirmedBookingValuePaisa)}
          </p>
          <p className="text-xs text-muted">
            {report.statusCounts.confirmed + report.statusCounts.completed}{" "}
            confirmed/completed
          </p>
        </div>

        <div className="rounded-xl border border-lime/35 bg-surface p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Verified Direct Payments
          </p>
          <p className="mt-1.5 text-2xl font-bold text-lime">
            {formatBdtFromPaisa(report.financials.verifiedPaymentsPaisa)}
          </p>
          <p className="text-xs text-muted">
            {report.financials.verifiedPaymentsCount} verified ·{" "}
            <span className="text-amber-300">
              {report.financials.unverifiedPaymentsCount} unverified (
              {formatBdtFromPaisa(report.financials.unverifiedPaymentsPaisa)})
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Platform Commission
          </p>
          <p className="mt-1.5 text-2xl font-bold text-ink">
            {formatBdtFromPaisa(report.financials.commissionGeneratedPaisa)}
          </p>
          <p className="text-xs text-muted">
            Settled:{" "}
            <strong className="text-lime">
              {formatBdtFromPaisa(report.financials.commissionSettledPaisa)}
            </strong>
          </p>
        </div>
      </section>

      {/* Separate Status Counts Grid (PRD 10.1) */}
      <section className="rounded-xl border border-line bg-surface p-5 shadow-xs space-y-3">
        <h2 className="text-sm font-semibold text-ink">
          Booking Status Breakdown ({report.statusCounts.totalBookings} Total)
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            {
              label: "Awaiting Owner Approval",
              value: report.statusCounts.pendingOwnerApproval,
              tone: "text-amber-300",
            },
            {
              label: "Accepted (Awaiting Pay)",
              value: report.statusCounts.acceptedAwaitingPayment,
              tone: "text-accent",
            },
            {
              label: "Payment Verify Pending",
              value: report.statusCounts.paymentVerificationPending,
              tone: "text-amber-200",
            },
            {
              label: "Confirmed Bookings",
              value: report.statusCounts.confirmed,
              tone: "text-lime",
            },
            {
              label: "Completed Bookings",
              value: report.statusCounts.completed,
              tone: "text-lime",
            },
            {
              label: "Rejected Requests",
              value: report.statusCounts.rejected,
              tone: "text-rose-300",
            },
            {
              label: "Expired Requests",
              value: report.statusCounts.expired,
              tone: "text-muted",
            },
            {
              label: "Cancellation Requested",
              value: report.statusCounts.cancellationRequested,
              tone: "text-amber-300",
            },
            {
              label: "Cancelled Bookings",
              value: report.statusCounts.cancelled,
              tone: "text-rose-300",
            },
            {
              label: "Disputed / No-Show",
              value: report.statusCounts.disputed + report.statusCounts.noShow,
              tone: "text-rose-200",
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-line/70 bg-paper/75 p-3"
            >
              <p className="text-[11px] font-medium text-muted">
                {item.label}
              </p>
              <p className={`mt-1 text-xl font-bold ${item.tone}`}>
                {item.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Charts: Daily Trend & Peak Booking Hours */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Daily Trend */}
        <section className="rounded-xl border border-line bg-surface p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">
              Daily Booking Volume ({report.range.basisLabel})
            </h2>
            <span className="text-[11px] text-muted">
              Dark = Confirmed · Light = All Requests
            </span>
          </div>
          {report.dailyTrend.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted">
              No booking activity in this window.
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {report.dailyTrend.map((day) => {
                const totalPct = Math.round(
                  (day.totalCount / maxDailyCount) * 100,
                );
                const confPct = Math.round(
                  (day.confirmedCount / maxDailyCount) * 100,
                );
                return (
                  <div
                    key={day.date}
                    className="grid grid-cols-12 items-center gap-2 text-xs"
                  >
                    <span className="col-span-3 font-mono text-[11px] text-muted">
                      {day.date}
                    </span>
                    <div className="col-span-6 h-4 overflow-hidden rounded bg-raised relative">
                      <div
                        className="h-full bg-accent/45"
                        style={{ width: `${totalPct}%` }}
                      />
                      <div
                        className="absolute inset-y-0 left-0 bg-violet"
                        style={{ width: `${confPct}%` }}
                      />
                    </div>
                    <span className="col-span-3 text-right text-[11px] font-semibold text-muted">
                      {day.confirmedCount}/{day.totalCount}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Peak Booking Hours */}
        <section className="rounded-xl border border-line bg-surface p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">
              Peak Booking Hours (Scheduled Slot Start · Asia/Dhaka)
            </h2>
            <span className="text-[11px] text-muted">
              Confirmed / Total
            </span>
          </div>
          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {visiblePeakHours.map((h) => {
              const totalPct = Math.round((h.totalCount / maxPeakCount) * 100);
              const confPct = Math.round(
                (h.confirmedCount / maxPeakCount) * 100,
              );
              return (
                <div
                  key={h.hour}
                  className="grid grid-cols-12 items-center gap-2 text-xs"
                >
                  <span className="col-span-3 font-mono text-[11px] text-muted">
                    {h.label}
                  </span>
                  <div className="col-span-6 h-3.5 overflow-hidden rounded bg-raised relative">
                    <div
                      className="h-full bg-sky-200"
                      style={{ width: `${totalPct}%` }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 bg-sky-700"
                      style={{ width: `${confPct}%` }}
                    />
                  </div>
                  <span className="col-span-3 text-right text-[11px] font-semibold text-muted">
                    {h.confirmedCount}/{h.totalCount}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Turf-wise / Owner-wise / Area-wise Breakdown Tables */}
      <section className="space-y-4">
        <div
          className="flex flex-wrap gap-2 border-b border-line pb-2"
          role="tablist"
          aria-label="Analytics Breakdowns"
        >
          <button
            type="button"
            role="tab"
            aria-selected={breakdownTab === "turfs"}
            onClick={() => setBreakdownTab("turfs")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              breakdownTab === "turfs"
                ? "bg-violet text-white"
                : "bg-raised text-muted hover:bg-raised"
            }`}
          >
            Most-Booked Turfs ({report.byTurf.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={breakdownTab === "owners"}
            onClick={() => setBreakdownTab("owners")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              breakdownTab === "owners"
                ? "bg-violet text-white"
                : "bg-raised text-muted hover:bg-raised"
            }`}
          >
            Owner-wise Report ({report.byOwner.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={breakdownTab === "areas"}
            onClick={() => setBreakdownTab("areas")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              breakdownTab === "areas"
                ? "bg-violet text-white"
                : "bg-raised text-muted hover:bg-raised"
            }`}
          >
            Area-wise Report ({report.byArea.length})
          </button>
        </div>

        {breakdownTab === "turfs" && (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
            {report.byTurf.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted">
                No turf bookings recorded in the selected window.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-line text-left text-xs">
                <thead className="bg-paper font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3">Turf</th>
                    <th className="px-4 py-3">Area / City</th>
                    <th className="px-4 py-3">Total Requests</th>
                    <th className="px-4 py-3">Confirmed</th>
                    <th className="px-4 py-3">Completed</th>
                    <th className="px-4 py-3 text-right">Confirmed Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {report.byTurf.map((t) => (
                    <tr key={t.turfId} className="hover:bg-paper/75">
                      <td className="px-4 py-3 font-semibold text-ink">
                        {t.turfName}
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {t.area}, {t.city}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">
                        {t.totalCount}
                      </td>
                      <td className="px-4 py-3 text-lime font-semibold">
                        {t.confirmedCount}
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {t.completedCount}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-ink">
                        {formatBdtFromPaisa(t.confirmedValuePaisa)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {breakdownTab === "owners" && (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
            {report.byOwner.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted">
                No owner bookings recorded in the selected window.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-line text-left text-xs">
                <thead className="bg-paper font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3">Business / Owner</th>
                    <th className="px-4 py-3">Total Requests</th>
                    <th className="px-4 py-3">Confirmed</th>
                    <th className="px-4 py-3">Completed</th>
                    <th className="px-4 py-3 text-right">Confirmed Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {report.byOwner.map((o) => (
                    <tr key={o.ownerId} className="hover:bg-paper/75">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">
                          {o.businessName}
                        </p>
                        <p className="text-muted">{o.ownerName}</p>
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">
                        {o.totalCount}
                      </td>
                      <td className="px-4 py-3 text-lime font-semibold">
                        {o.confirmedCount}
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {o.completedCount}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-ink">
                        {formatBdtFromPaisa(o.confirmedValuePaisa)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {breakdownTab === "areas" && (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-xs">
            {report.byArea.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted">
                No area-wise booking records in the selected window.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-line text-left text-xs">
                <thead className="bg-paper font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3">Area</th>
                    <th className="px-4 py-3">City</th>
                    <th className="px-4 py-3">Total Requests</th>
                    <th className="px-4 py-3">Confirmed / Completed</th>
                    <th className="px-4 py-3 text-right">Confirmed Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {report.byArea.map((a) => (
                    <tr
                      key={`${a.area}-${a.city}`}
                      className="hover:bg-paper/75"
                    >
                      <td className="px-4 py-3 font-semibold text-ink">
                        {a.area}
                      </td>
                      <td className="px-4 py-3 text-muted">{a.city}</td>
                      <td className="px-4 py-3 font-medium text-ink">
                        {a.totalCount}
                      </td>
                      <td className="px-4 py-3 text-lime font-semibold">
                        {a.confirmedCount}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-ink">
                        {formatBdtFromPaisa(a.confirmedValuePaisa)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
