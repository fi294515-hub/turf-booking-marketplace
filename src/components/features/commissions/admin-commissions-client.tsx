"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import { PAYMENT_METHOD_LABELS } from "@/lib/validators/payment";
import type {
  CommissionLedgerItem,
  CommissionSettlementPaymentItem,
  CommissionStatementItem,
  OwnerCommissionSummaryRow,
} from "@/services/commission.service";
import type { PlatformPolicyDefaults } from "@/types/domain";

interface AdminCommissionsClientProps {
  totalGeneratedPaisa: number;
  totalAdjustmentsPaisa: number;
  totalSettledPaisa: number;
  totalOutstandingPaisa: number;
  ownerSummaries: OwnerCommissionSummaryRow[];
  statements: CommissionStatementItem[];
  settlements: CommissionSettlementPaymentItem[];
  ledger: CommissionLedgerItem[];
  policies: PlatformPolicyDefaults;
  defaultStatementMonth: string;
}

function formatBdt(amount: number): string {
  return formatBdtFromPaisa(parseNumericStringToPaisa(amount.toFixed(2)));
}

function getEntryBadgeVariant(
  entryType: CommissionLedgerItem["entryType"],
): "info" | "success" | "warning" | "danger" {
  switch (entryType) {
    case "accrual":
      return "info";
    case "settlement":
      return "success";
    case "reversal":
      return "danger";
    case "adjustment":
      return "warning";
  }
}

function getSettlementStatusVariant(
  status: string,
): "success" | "warning" | "danger" | "neutral" {
  if (status === "confirmed") return "success";
  if (status === "submitted") return "warning";
  if (status === "rejected") return "danger";
  return "neutral";
}

function getStatementStatusVariant(
  status: string,
): "success" | "warning" | "danger" | "neutral" {
  if (status === "settled") return "success";
  if (status === "issued" || status === "partially_paid") return "warning";
  if (status === "overdue") return "danger";
  return "neutral";
}

export function AdminCommissionsClient({
  totalGeneratedPaisa,
  totalAdjustmentsPaisa,
  totalSettledPaisa,
  totalOutstandingPaisa,
  ownerSummaries,
  statements,
  settlements,
  ledger,
  policies,
  defaultStatementMonth,
}: AdminCommissionsClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<
    "owners" | "settlements" | "statements" | "ledger"
  >("owners");

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // 1. Global Commission & Policy Form
  const [globalCommission, setGlobalCommission] = useState(
    String(policies.defaultCommissionPercent),
  );
  const [ownerDeadline, setOwnerDeadline] = useState(
    String(policies.ownerResponseDeadlineMinutes),
  );
  const [customerDeadline, setCustomerDeadline] = useState(
    String(policies.customerPaymentDeadlineMinutes),
  );
  const [cashEnabled, setCashEnabled] = useState(policies.cashAtVenueEnabled);
  const [policyReason, setPolicyReason] = useState("");
  const [savingPolicy, setSavingPolicy] = useState(false);

  // 2. Owner-specific Commission Rate Form
  const firstOwner = ownerSummaries[0];
  const [rateOwnerId, setRateOwnerId] = useState(firstOwner?.ownerId ?? "");
  const [customRate, setCustomRate] = useState(
    firstOwner?.customCommissionRate !== null &&
      firstOwner?.customCommissionRate !== undefined
      ? String(firstOwner.customCommissionRate)
      : "",
  );
  const [effectiveFrom, setEffectiveFrom] = useState(
    firstOwner?.customCommissionEffectiveFrom ?? "",
  );
  const [rateReason, setRateReason] = useState("");
  const [savingRate, setSavingRate] = useState(false);

  // 3. Monthly Statement Generation
  const [statementMonth, setStatementMonth] = useState(defaultStatementMonth);
  const [generatingStatements, setGeneratingStatements] = useState(false);

  // 4. Ledger Adjustment / Reversal Form
  const [adjOwnerId, setAdjOwnerId] = useState(
    ownerSummaries[0]?.ownerId ?? "",
  );
  const [adjType, setAdjType] = useState<"adjustment" | "reversal">(
    "adjustment",
  );
  const [adjAmount, setAdjAmount] = useState("");
  const [adjStatementId, setAdjStatementId] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [savingAdjustment, setSavingAdjustment] = useState(false);

  // 5. Settlement confirmation state
  const [processingPaymentId, setProcessingPaymentId] = useState<string | null>(
    null,
  );
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});

  const pendingSettlements = settlements.filter(
    (s) => s.status === "submitted",
  );

  async function handleSaveGlobalPolicies(e: FormEvent) {
    e.preventDefault();
    setSavingPolicy(true);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultCommissionPercent: Number(globalCommission),
          ownerResponseDeadlineMinutes: Number(ownerDeadline),
          customerPaymentDeadlineMinutes: Number(customerDeadline),
          cashAtVenueEnabled: cashEnabled,
          reason: policyReason,
        }),
      });
      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      if (!response.ok) {
        setBannerError(payload.error?.message ?? "Failed to update settings.");
        return;
      }
      setBannerSuccess(
        "Platform commission and deadline policies updated. Historical bookings retain their snapshotted rates.",
      );
      setPolicyReason("");
      router.refresh();
    } catch {
      setBannerError("Network error while updating global policies.");
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handleSaveOwnerRate(e: FormEvent) {
    e.preventDefault();
    if (!rateOwnerId) return;
    setSavingRate(true);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      const response = await fetch("/api/admin/commissions/owner-rate", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId: rateOwnerId,
          customCommissionRate: customRate.trim() === "" ? null : customRate,
          customCommissionEffectiveFrom: effectiveFrom.trim() || null,
          reason: rateReason,
        }),
      });
      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      if (!response.ok) {
        setBannerError(
          payload.error?.message ?? "Failed to update owner commission rate.",
        );
        return;
      }
      setBannerSuccess(
        customRate.trim() === ""
          ? "Owner commission override cleared; owner now uses the global platform rate."
          : `Owner custom commission rate updated to ${customRate}%.`,
      );
      setRateReason("");
      router.refresh();
    } catch {
      setBannerError("Network error while updating owner commission rate.");
    } finally {
      setSavingRate(false);
    }
  }

  async function handleGenerateStatements(e: FormEvent) {
    e.preventDefault();
    setGeneratingStatements(true);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      const response = await fetch("/api/admin/commissions/statements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statementMonth }),
      });
      const payload = (await response.json()) as {
        data?: { generatedCount: number; statementMonth: string };
        error?: { message?: string };
      };
      if (!response.ok) {
        setBannerError(
          payload.error?.message ?? "Failed to generate monthly statements.",
        );
        return;
      }
      setBannerSuccess(
        `Generated or refreshed ${payload.data?.generatedCount ?? 0} monthly statement(s) for ${statementMonth}.`,
      );
      setActiveTab("statements");
      router.refresh();
    } catch {
      setBannerError("Network error while generating statements.");
    } finally {
      setGeneratingStatements(false);
    }
  }

  async function handleRecordAdjustment(e: FormEvent) {
    e.preventDefault();
    if (!adjOwnerId) return;
    setSavingAdjustment(true);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      const response = await fetch("/api/admin/commissions/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId: adjOwnerId,
          entryType: adjType,
          amountBdt: adjAmount,
          statementId: adjStatementId || null,
          reason: adjReason,
        }),
      });
      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      if (!response.ok) {
        setBannerError(
          payload.error?.message ?? "Failed to record ledger entry.",
        );
        return;
      }
      setBannerSuccess(
        `Immutable ${adjType} entry recorded in the commission ledger.`,
      );
      setAdjAmount("");
      setAdjReason("");
      setActiveTab("ledger");
      router.refresh();
    } catch {
      setBannerError("Network error while recording commission adjustment.");
    } finally {
      setSavingAdjustment(false);
    }
  }

  async function handleSettlementDecision(
    commissionPaymentId: string,
    decision: "confirm" | "reject",
  ) {
    setProcessingPaymentId(commissionPaymentId);
    setBannerError(null);
    setBannerSuccess(null);

    try {
      const noteValue = rejectNotes[commissionPaymentId]?.trim();
      const response = await fetch(
        "/api/admin/commissions/settlements/confirm",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            commissionPaymentId,
            decision,
            notes: noteValue || undefined,
          }),
        },
      );
      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      if (!response.ok) {
        setBannerError(
          payload.error?.message ?? "Failed to process settlement.",
        );
        return;
      }
      setBannerSuccess(
        decision === "confirm"
          ? "Owner commission settlement confirmed and recorded in the immutable ledger."
          : "Owner commission settlement rejected with audit note.",
      );
      router.refresh();
    } catch {
      setBannerError("Network error while processing settlement.");
    } finally {
      setProcessingPaymentId(null);
    }
  }

  const ownerStatementsForAdj = statements.filter(
    (s) => s.ownerId === adjOwnerId,
  );

  return (
    <div className="space-y-6">
      {/* Header Actions: CSV Exports */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <p className="text-xs text-slate-600">
          All financial figures are computed server-side from the immutable
          PostgreSQL commission ledger using exact decimal arithmetic.
        </p>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/admin/commissions/export?type=summary"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            Export Owner Summary CSV
          </a>
          <a
            href="/api/admin/commissions/export?type=ledger"
            className="inline-flex items-center justify-center rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            Export Full Ledger CSV
          </a>
        </div>
      </div>

      {bannerError && (
        <Alert variant="error" title="Action Failed">
          {bannerError}
        </Alert>
      )}

      {bannerSuccess && (
        <Alert variant="success" title="Updated">
          {bannerSuccess}
        </Alert>
      )}

      {/* Platform KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Commission Generated
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {formatBdtFromPaisa(totalGeneratedPaisa)}
          </p>
          <p className="text-xs text-slate-500">From verified bookings</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Net Adjustments / Reversals
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {totalAdjustmentsPaisa < 0 ? "-" : ""}
            {formatBdtFromPaisa(Math.abs(totalAdjustmentsPaisa))}
          </p>
          <p className="text-xs text-slate-500">Audited ledger entries</p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Commission Collected
          </p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-800">
            {formatBdtFromPaisa(totalSettledPaisa)}
          </p>
          <p className="text-xs text-slate-500">Confirmed owner settlements</p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Outstanding Commission
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-800">
            {formatBdtFromPaisa(totalOutstandingPaisa)}
          </p>
          <p className="text-xs text-slate-500">
            {pendingSettlements.length} settlement(s) awaiting review
          </p>
        </div>
      </div>

      {/* Pending Owner Settlements Queue */}
      {pendingSettlements.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/40 p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-amber-950">
            Pending Owner Settlements Requiring Confirmation (
            {pendingSettlements.length})
          </h2>
          <div className="mt-3 space-y-3">
            {pendingSettlements.map((pay) => (
              <div
                key={pay.id}
                className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-slate-900">
                    {pay.ownerName} — {formatBdt(pay.amountBdt)}
                  </p>
                  <p className="text-slate-600">
                    {PAYMENT_METHOD_LABELS[pay.paymentMethod]} &middot; Ref:{" "}
                    <span className="font-mono font-semibold text-slate-900">
                      {pay.transactionReference ?? "—"}
                    </span>{" "}
                    &middot; Submitted {formatDhakaDateTime(pay.createdAt)}
                  </p>
                  {pay.notes && (
                    <p className="text-slate-500">Owner note: {pay.notes}</p>
                  )}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    aria-label={`Review note for settlement ${pay.id}`}
                    placeholder="Optional note (required to reject)"
                    value={rejectNotes[pay.id] ?? ""}
                    onChange={(e) =>
                      setRejectNotes((prev) => ({
                        ...prev,
                        [pay.id]: e.target.value,
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={processingPaymentId === pay.id}
                    onClick={() => handleSettlementDecision(pay.id, "confirm")}
                  >
                    Confirm Received
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={processingPaymentId === pay.id}
                    onClick={() => handleSettlementDecision(pay.id, "reject")}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Configuration & Operational Forms */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Global Commission & Business Policies */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Global Commission &amp; Policy Settings
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Applies to newly verified bookings only. Historical bookings always
            keep their snapshotted commission rate.
          </p>

          <form
            onSubmit={handleSaveGlobalPolicies}
            className="mt-4 space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                id="global-commission-pct"
                label="Default Rate (%)"
                type="number"
                step="0.25"
                min="0"
                max="50"
                required
                value={globalCommission}
                onChange={(e) => setGlobalCommission(e.target.value)}
              />
              <Input
                id="owner-deadline-mins"
                label="Owner Hold (min)"
                type="number"
                min="1"
                max="1440"
                required
                value={ownerDeadline}
                onChange={(e) => setOwnerDeadline(e.target.value)}
              />
              <Input
                id="customer-deadline-mins"
                label="Pay Window (min)"
                type="number"
                min="1"
                max="1440"
                required
                value={customerDeadline}
                onChange={(e) => setCustomerDeadline(e.target.value)}
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={cashEnabled}
                onChange={(e) => setCashEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              Allow Cash at Venue payment workflow
            </label>

            <Input
              id="global-policy-reason"
              label="Audit Reason"
              type="text"
              required
              minLength={5}
              placeholder="e.g. Updated Q2 marketplace commission policy"
              value={policyReason}
              onChange={(e) => setPolicyReason(e.target.value)}
            />

            <Button type="submit" size="sm" disabled={savingPolicy}>
              {savingPolicy ? "Saving..." : "Save Global Policies"}
            </Button>
          </form>
        </section>

        {/* Owner-Specific Commission Override */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Owner-Specific Commission Override
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Set a custom commission percentage and effective date for an
            individual owner, or leave blank to revert to the global rate.
          </p>

          <form onSubmit={handleSaveOwnerRate} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="rate-owner-select"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Turf Owner
              </label>
              <select
                id="rate-owner-select"
                value={rateOwnerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setRateOwnerId(id);
                  const row = ownerSummaries.find((o) => o.ownerId === id);
                  setCustomRate(
                    row?.customCommissionRate !== null &&
                      row?.customCommissionRate !== undefined
                      ? String(row.customCommissionRate)
                      : "",
                  );
                  setEffectiveFrom(row?.customCommissionEffectiveFrom ?? "");
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              >
                {ownerSummaries.length === 0 ? (
                  <option value="">No owners registered</option>
                ) : (
                  ownerSummaries.map((owner) => (
                    <option key={owner.ownerId} value={owner.ownerId}>
                      {owner.businessName} (
                      {owner.customCommissionRate !== null
                        ? `${owner.customCommissionRate}%`
                        : "Global"}
                      )
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                id="owner-custom-rate"
                label="Custom Rate % (blank = Global)"
                type="number"
                step="0.25"
                min="0"
                max="50"
                placeholder="e.g. 8.5"
                value={customRate}
                onChange={(e) => setCustomRate(e.target.value)}
              />
              <Input
                id="owner-rate-effective"
                label="Effective Date (Dhaka)"
                type="date"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
              />
            </div>

            <Input
              id="owner-rate-reason"
              label="Audit Reason"
              type="text"
              required
              minLength={5}
              placeholder="e.g. Partner launch rate negotiated for 6 months"
              value={rateReason}
              onChange={(e) => setRateReason(e.target.value)}
            />

            <Button
              type="submit"
              size="sm"
              disabled={savingRate || ownerSummaries.length === 0}
            >
              {savingRate ? "Updating..." : "Update Owner Rate"}
            </Button>
          </form>
        </section>

        {/* Generate Monthly Commission Statements */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Generate Monthly Statements
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Aggregates eligible bookings, accrued commission, adjustments, and
            confirmed settlements for each owner in the selected Dhaka month.
          </p>

          <form
            onSubmit={handleGenerateStatements}
            className="mt-4 flex flex-wrap items-end gap-3"
          >
            <div className="min-w-[200px] flex-1">
              <Input
                id="statement-month-picker"
                label="Statement Month (YYYY-MM)"
                type="month"
                required
                value={statementMonth}
                onChange={(e) => setStatementMonth(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm" disabled={generatingStatements}>
              {generatingStatements
                ? "Generating..."
                : "Generate / Refresh Statements"}
            </Button>
          </form>
        </section>

        {/* Record Ledger Adjustment / Reversal */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            Record Ledger Adjustment or Reversal
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Financial history is immutable. Always record a reversal (negative
            BDT) or audited adjustment instead of modifying past entries.
          </p>

          <form onSubmit={handleRecordAdjustment} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="adj-owner-select"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Owner
                </label>
                <select
                  id="adj-owner-select"
                  value={adjOwnerId}
                  onChange={(e) => {
                    setAdjOwnerId(e.target.value);
                    setAdjStatementId("");
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                >
                  {ownerSummaries.length === 0 ? (
                    <option value="">No owners registered</option>
                  ) : (
                    ownerSummaries.map((o) => (
                      <option key={o.ownerId} value={o.ownerId}>
                        {o.businessName}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="adj-entry-type"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Entry Type
                </label>
                <select
                  id="adj-entry-type"
                  value={adjType}
                  onChange={(e) =>
                    setAdjType(e.target.value as "adjustment" | "reversal")
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                >
                  <option value="adjustment">Adjustment (+/- BDT)</option>
                  <option value="reversal">Reversal (Negative BDT)</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                id="adj-amount-bdt"
                label={
                  adjType === "reversal"
                    ? "Reversal Amount (Negative BDT)"
                    : "Adjustment Amount (BDT)"
                }
                type="number"
                step="0.01"
                required
                placeholder={adjType === "reversal" ? "-200.00" : "100.00"}
                value={adjAmount}
                onChange={(e) => setAdjAmount(e.target.value)}
              />

              <div>
                <label
                  htmlFor="adj-statement-select"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Apply to Statement (Optional)
                </label>
                <select
                  id="adj-statement-select"
                  value={adjStatementId}
                  onChange={(e) => setAdjStatementId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                >
                  <option value="">Account ledger only</option>
                  {ownerStatementsForAdj.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.statementMonth.slice(0, 7)} (Outstanding{" "}
                      {formatBdt(s.outstandingBdt)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Input
              id="adj-reason"
              label="Mandatory Audit Reason"
              type="text"
              required
              minLength={5}
              placeholder="e.g. Approved refund reversal for cancelled rainout booking"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
            />

            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={savingAdjustment || ownerSummaries.length === 0}
            >
              {savingAdjustment ? "Recording..." : "Append Ledger Entry"}
            </Button>
          </form>
        </section>
      </div>

      {/* Data Tables Tabs */}
      <div className="space-y-4">
        <div
          className="flex flex-wrap gap-2 border-b border-slate-200 pb-2"
          role="tablist"
          aria-label="Admin Commission Tables"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "owners"}
            onClick={() => setActiveTab("owners")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === "owners"
                ? "bg-emerald-700 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Owner Balances ({ownerSummaries.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "settlements"}
            onClick={() => setActiveTab("settlements")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === "settlements"
                ? "bg-emerald-700 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Settlements ({settlements.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "statements"}
            onClick={() => setActiveTab("statements")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === "statements"
                ? "bg-emerald-700 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Monthly Statements ({statements.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ledger"}
            onClick={() => setActiveTab("ledger")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === "ledger"
                ? "bg-emerald-700 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Immutable Ledger ({ledger.length})
          </button>
        </div>

        {/* Owner Balances */}
        {activeTab === "owners" && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            {ownerSummaries.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600">
                No turf owners onboarded yet.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Owner / Business</th>
                    <th className="px-4 py-3">Rate Policy</th>
                    <th className="px-4 py-3">Eligible Bookings</th>
                    <th className="px-4 py-3">Generated</th>
                    <th className="px-4 py-3">Adjustments</th>
                    <th className="px-4 py-3">Settled</th>
                    <th className="px-4 py-3">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ownerSummaries.map((row) => (
                    <tr key={row.ownerId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {row.businessName}
                        </p>
                        <p className="text-slate-500">{row.ownerName}</p>
                      </td>
                      <td className="px-4 py-3">
                        {row.customCommissionRate !== null ? (
                          <div>
                            <Badge variant="info">
                              {row.customCommissionRate.toFixed(2)}% Custom
                            </Badge>
                            {row.customCommissionEffectiveFrom && (
                              <span className="mt-0.5 block text-[10px] text-slate-500">
                                Effective {row.customCommissionEffectiveFrom}
                              </span>
                            )}
                          </div>
                        ) : (
                          <Badge variant="neutral">
                            Global ({policies.defaultCommissionPercent}%)
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatBdtFromPaisa(row.eligibleBookingsPaisa)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {formatBdtFromPaisa(row.generatedPaisa)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {row.adjustmentsPaisa < 0 ? "-" : ""}
                        {formatBdtFromPaisa(Math.abs(row.adjustmentsPaisa))}
                      </td>
                      <td className="px-4 py-3 text-emerald-700">
                        {formatBdtFromPaisa(row.settledPaisa)}
                      </td>
                      <td className="px-4 py-3 font-bold text-amber-800">
                        {formatBdtFromPaisa(row.outstandingPaisa)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Settlements */}
        {activeTab === "settlements" && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            {settlements.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600">
                No owner commission settlement records yet.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3">Method &amp; Reference</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Submitted / Confirmed</th>
                    <th className="px-4 py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {settlements.map((pay) => (
                    <tr key={pay.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {pay.ownerName}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {PAYMENT_METHOD_LABELS[pay.paymentMethod]}
                        </p>
                        <p className="font-mono text-slate-500">
                          {pay.transactionReference ?? "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {formatBdt(pay.amountBdt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={getSettlementStatusVariant(pay.status)}>
                          {pay.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <p>{formatDhakaDateTime(pay.createdAt)}</p>
                        {pay.confirmedAt && (
                          <p className="text-[10px] text-emerald-700">
                            Confirmed {formatDhakaDateTime(pay.confirmedAt)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {pay.notes ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Monthly Statements */}
        {activeTab === "statements" && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            {statements.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600">
                No monthly statements generated yet. Use the form above to
                generate statements for any month.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Month</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3">Eligible Bookings</th>
                    <th className="px-4 py-3">Commission</th>
                    <th className="px-4 py-3">Adjustments</th>
                    <th className="px-4 py-3">Settled</th>
                    <th className="px-4 py-3">Outstanding</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {statements.map((stmt) => (
                    <tr key={stmt.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {stmt.statementMonth.slice(0, 7)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {stmt.ownerName}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatBdt(stmt.totalEligibleBookingsBdt)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {formatBdt(stmt.totalCommissionBdt)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatBdt(stmt.totalAdjustmentsBdt)}
                      </td>
                      <td className="px-4 py-3 text-emerald-700">
                        {formatBdt(stmt.totalSettledBdt)}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {formatBdt(stmt.outstandingBdt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={getStatementStatusVariant(stmt.status)}>
                          {stmt.status.replaceAll("_", " ")}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Immutable Ledger */}
        {activeTab === "ledger" && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            {ledger.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-600">
                No commission ledger entries recorded yet.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Date (Dhaka)</th>
                    <th className="px-4 py-3">Owner</th>
                    <th className="px-4 py-3">Booking Ref</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Eligible</th>
                    <th className="px-4 py-3">Rate</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Reason / Settlement Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledger.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-slate-700">
                        {formatDhakaDateTime(item.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {item.ownerName}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-800">
                        {item.bookingReference ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={getEntryBadgeVariant(item.entryType)}>
                          {item.entryType}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.eligibleBookingAmountBdt > 0
                          ? formatBdt(item.eligibleBookingAmountBdt)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.entryType === "accrual"
                          ? `${item.commissionRate.toFixed(2)}%`
                          : "—"}
                      </td>
                      <td
                        className={`px-4 py-3 font-bold ${
                          item.commissionAmountBdt < 0
                            ? "text-emerald-700"
                            : "text-slate-900"
                        }`}
                      >
                        {item.commissionAmountBdt > 0 ? "+" : ""}
                        {formatBdt(item.commissionAmountBdt)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.settlementReference && (
                          <span className="mr-1.5 font-mono text-slate-800">
                            [{item.settlementReference}]
                          </span>
                        )}
                        {item.reason ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
