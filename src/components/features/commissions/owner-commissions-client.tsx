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
} from "@/services/commission.service";

interface OwnerCommissionsClientProps {
  outstandingPaisa: number;
  generatedThisMonthPaisa: number;
  totalSettledPaisa: number;
  totalGeneratedPaisa: number;
  ledger: CommissionLedgerItem[];
  statements: CommissionStatementItem[];
  settlements: CommissionSettlementPaymentItem[];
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
): "success" | "warning" | "danger" | "info" | "neutral" {
  if (status === "settled") return "success";
  if (status === "issued" || status === "partially_paid") return "warning";
  if (status === "overdue") return "danger";
  return "neutral";
}

export function OwnerCommissionsClient({
  outstandingPaisa,
  generatedThisMonthPaisa,
  totalSettledPaisa,
  totalGeneratedPaisa,
  ledger,
  statements,
  settlements,
}: OwnerCommissionsClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<
    "statements" | "settlements" | "ledger"
  >("statements");

  const openStatements = statements.filter((s) => s.outstandingBdt > 0);

  const [statementId, setStatementId] = useState<string>(
    openStatements[0]?.id ?? "",
  );
  const [paymentMethod, setPaymentMethod] = useState<
    "bkash" | "nagad" | "bank_transfer" | "other"
  >("bkash");
  const [amountBdt, setAmountBdt] = useState<string>(
    openStatements[0]
      ? openStatements[0].outstandingBdt.toFixed(2)
      : outstandingPaisa > 0
        ? (outstandingPaisa / 100).toFixed(2)
        : "",
  );
  const [transactionReference, setTransactionReference] = useState("");
  const [notes, setNotes] = useState("");
  const [settlementIdempotencyKey, setSettlementIdempotencyKey] = useState<string>(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `settle-${crypto.randomUUID()}`
      : `settle-${Date.now()}`,
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function handleStatementSelect(nextId: string) {
    setStatementId(nextId);
    const chosen = statements.find((s) => s.id === nextId);
    if (chosen && chosen.outstandingBdt > 0) {
      setAmountBdt(chosen.outstandingBdt.toFixed(2));
    }
  }

  async function handleSubmitSettlement(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const response = await fetch("/api/owner/commissions/settlement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountBdt,
          paymentMethod,
          transactionReference,
          statementId: statementId || null,
          notes: notes.trim() || null,
          idempotencyKey: settlementIdempotencyKey,
        }),
      });

      const payload = (await response.json()) as {
        error?: { message?: string };
      };

      if (!response.ok) {
        setErrorMessage(
          payload.error?.message ?? "Failed to submit commission settlement.",
        );
        return;
      }

      setSuccessMessage(
        "Commission settlement submitted. Your balance will update once the platform administrator confirms receipt.",
      );
      setTransactionReference("");
      setNotes("");
      setSettlementIdempotencyKey(
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? `settle-${crypto.randomUUID()}`
          : `settle-${Date.now()}`,
      );
      setActiveTab("settlements");
      router.refresh();
    } catch {
      setErrorMessage("Network error while submitting settlement.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-amber-400/35 bg-surface p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Outstanding Commission
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-200">
            {formatBdtFromPaisa(outstandingPaisa)}
          </p>
          <p className="text-xs text-muted">Due to platform</p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Generated This Month
          </p>
          <p className="mt-1.5 text-2xl font-bold text-ink">
            {formatBdtFromPaisa(generatedThisMonthPaisa)}
          </p>
          <p className="text-xs text-muted">Current Dhaka month</p>
        </div>

        <div className="rounded-xl border border-lime/35 bg-surface p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Previously Settled
          </p>
          <p className="mt-1.5 text-2xl font-bold text-lime">
            {formatBdtFromPaisa(totalSettledPaisa)}
          </p>
          <p className="text-xs text-muted">Confirmed by admin</p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Total Commission Generated
          </p>
          <p className="mt-1.5 text-2xl font-bold text-ink">
            {formatBdtFromPaisa(totalGeneratedPaisa)}
          </p>
          <p className="text-xs text-muted">All-time eligible bookings</p>
        </div>
      </div>

      {/* Submit Commission Settlement Form */}
      <section className="rounded-xl border border-line bg-surface p-5 shadow-xs">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-ink">
            Submit Commission Settlement Payment
          </h2>
          <p className="text-xs text-muted">
            After transferring your platform commission via bKash, Nagad, or
            bank transfer, submit the transaction reference here for
            administrator confirmation.
          </p>
        </div>

        {errorMessage && (
          <div className="mb-4">
            <Alert variant="error" title="Submission Failed">
              {errorMessage}
            </Alert>
          </div>
        )}

        {successMessage && (
          <div className="mb-4">
            <Alert variant="success" title="Settlement Submitted">
              {successMessage}
            </Alert>
          </div>
        )}

        <form
          onSubmit={handleSubmitSettlement}
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <div>
            <label
              htmlFor="owner-settlement-statement"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Monthly Statement (Optional)
            </label>
            <select
              id="owner-settlement-statement"
              value={statementId}
              onChange={(e) => handleStatementSelect(e.target.value)}
              className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              <option value="">General account settlement</option>
              {statements.map((stmt) => (
                <option key={stmt.id} value={stmt.id}>
                  {stmt.statementMonth.slice(0, 7)} — Outstanding{" "}
                  {formatBdt(stmt.outstandingBdt)} ({stmt.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="owner-settlement-method"
              className="mb-1.5 block text-xs font-medium text-muted"
            >
              Payment Method
            </label>
            <select
              id="owner-settlement-method"
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(
                  e.target.value as
                    | "bkash"
                    | "nagad"
                    | "bank_transfer"
                    | "other",
                )
              }
              className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="other">Other Approved Method</option>
            </select>
          </div>

          <Input
            id="owner-settlement-amount"
            label="Amount Paid (BDT)"
            type="number"
            step="0.01"
            min="1"
            required
            placeholder="e.g. 1200.00"
            value={amountBdt}
            onChange={(e) => setAmountBdt(e.target.value)}
          />

          <Input
            id="owner-settlement-trx"
            label="Transaction Reference / TrxID"
            type="text"
            required
            placeholder="e.g. BKASH9A8B7C6D"
            value={transactionReference}
            onChange={(e) => setTransactionReference(e.target.value)}
          />

          <div className="sm:col-span-2">
            <Input
              id="owner-settlement-notes"
              label="Notes (Optional)"
              type="text"
              placeholder="Sender mobile number, bank branch, or remarks"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
            <Button type="submit" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Settlement for Review"}
            </Button>
          </div>
        </form>
      </section>

      {/* Tabs */}
      <div className="space-y-4">
        <div
          className="flex flex-wrap gap-2 border-b border-line pb-2"
          role="tablist"
          aria-label="Owner Commission Records"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "statements"}
            onClick={() => setActiveTab("statements")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === "statements"
                ? "bg-violet text-white"
                : "bg-raised text-muted hover:bg-raised"
            }`}
          >
            Monthly Statements ({statements.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "settlements"}
            onClick={() => setActiveTab("settlements")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === "settlements"
                ? "bg-violet text-white"
                : "bg-raised text-muted hover:bg-raised"
            }`}
          >
            Settlement History ({settlements.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ledger"}
            onClick={() => setActiveTab("ledger")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === "ledger"
                ? "bg-violet text-white"
                : "bg-raised text-muted hover:bg-raised"
            }`}
          >
            Booking-wise Commission Ledger ({ledger.length})
          </button>
        </div>

        {/* Monthly Statements */}
        {activeTab === "statements" && (
          <div className="rounded-xl border border-line bg-surface shadow-xs">
            {statements.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted">
                No monthly commission statements have been issued yet.
              </div>
            ) : (
              <>
                <div className="divide-y divide-line/70 sm:hidden">
                  {statements.map((stmt) => (
                    <div key={stmt.id} className="space-y-2 p-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ink">
                          {stmt.statementMonth.slice(0, 7)}
                        </span>
                        <Badge variant={getStatementStatusVariant(stmt.status)}>
                          {stmt.status.replaceAll("_", " ")}
                        </Badge>
                      </div>
                      <dl className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <dt className="text-muted">Eligible Bookings</dt>
                          <dd className="font-semibold text-ink">
                            {formatBdt(stmt.totalEligibleBookingsBdt)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Commission</dt>
                          <dd className="font-semibold text-ink">
                            {formatBdt(stmt.totalCommissionBdt)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Settled</dt>
                          <dd className="font-semibold text-lime">
                            {formatBdt(stmt.totalSettledBdt)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Outstanding</dt>
                          <dd className="font-bold text-ink">
                            {formatBdt(stmt.outstandingBdt)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="min-w-full divide-y divide-line text-left text-xs">
                    <thead className="bg-paper font-semibold uppercase tracking-wide text-muted">
                      <tr>
                        <th className="whitespace-nowrap px-4 py-3">Month</th>
                        <th className="whitespace-nowrap px-4 py-3">Eligible Bookings</th>
                        <th className="whitespace-nowrap px-4 py-3">Commission</th>
                        <th className="whitespace-nowrap px-4 py-3">Adjustments</th>
                        <th className="whitespace-nowrap px-4 py-3">Settled</th>
                        <th className="whitespace-nowrap px-4 py-3">Outstanding</th>
                        <th className="whitespace-nowrap px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/70">
                      {statements.map((stmt) => (
                        <tr key={stmt.id} className="hover:bg-paper/75">
                          <td className="whitespace-nowrap px-4 py-3 font-semibold text-ink">
                            {stmt.statementMonth.slice(0, 7)}
                            {stmt.dueAt && (
                              <span className="block text-[10px] font-normal text-muted">
                                Due {formatDhakaDateTime(stmt.dueAt)}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted">
                            {formatBdt(stmt.totalEligibleBookingsBdt)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-ink">
                            {formatBdt(stmt.totalCommissionBdt)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted">
                            {formatBdt(stmt.totalAdjustmentsBdt)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-lime">
                            {formatBdt(stmt.totalSettledBdt)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-bold text-ink">
                            {formatBdt(stmt.outstandingBdt)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <Badge variant={getStatementStatusVariant(stmt.status)}>
                              {stmt.status.replaceAll("_", " ")}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* Settlement History */}
        {activeTab === "settlements" && (
          <div className="rounded-xl border border-line bg-surface shadow-xs">
            {settlements.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted">
                You have not submitted any commission settlements yet.
              </div>
            ) : (
              <>
                <div className="divide-y divide-line/70 sm:hidden">
                  {settlements.map((pay) => (
                    <div key={pay.id} className="space-y-2 p-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ink">
                          {formatBdt(pay.amountBdt)}
                        </span>
                        <Badge variant={getSettlementStatusVariant(pay.status)}>
                          {pay.status}
                        </Badge>
                      </div>
                      <p className="text-ink">
                        {PAYMENT_METHOD_LABELS[pay.paymentMethod]} ·{" "}
                        <span className="font-mono text-muted">
                          {pay.transactionReference ?? "—"}
                        </span>
                      </p>
                      <p className="text-[11px] text-muted">
                        {formatDhakaDateTime(pay.createdAt)}
                      </p>
                      {pay.notes ? (
                        <p className="text-[11px] text-muted">{pay.notes}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="min-w-full divide-y divide-line text-left text-xs">
                    <thead className="bg-paper font-semibold uppercase tracking-wide text-muted">
                      <tr>
                        <th className="whitespace-nowrap px-4 py-3">Submitted At</th>
                        <th className="whitespace-nowrap px-4 py-3">Method &amp; Reference</th>
                        <th className="whitespace-nowrap px-4 py-3">Amount</th>
                        <th className="whitespace-nowrap px-4 py-3">Status</th>
                        <th className="whitespace-nowrap px-4 py-3">Notes / Review</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/70">
                      {settlements.map((pay) => (
                        <tr key={pay.id} className="hover:bg-paper/75">
                          <td className="whitespace-nowrap px-4 py-3 text-muted">
                            {formatDhakaDateTime(pay.createdAt)}
                            {pay.confirmedAt && (
                              <span className="block text-[10px] text-muted">
                                Confirmed {formatDhakaDateTime(pay.confirmedAt)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-ink">
                              {PAYMENT_METHOD_LABELS[pay.paymentMethod]}
                            </p>
                            <p className="font-mono text-muted">
                              {pay.transactionReference ?? "—"}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-bold text-ink">
                            {formatBdt(pay.amountBdt)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <Badge variant={getSettlementStatusVariant(pay.status)}>
                              {pay.status}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {pay.notes ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* Booking-wise Commission Ledger */}
        {activeTab === "ledger" && (
          <div className="rounded-xl border border-line bg-surface shadow-xs">
            {ledger.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted">
                No commission ledger entries recorded yet. Commissions accrue
                automatically when customer payments are verified.
              </div>
            ) : (
              <>
                <div className="divide-y divide-line/70 sm:hidden">
                  {ledger.map((item) => (
                    <div key={item.id} className="space-y-2 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-ink">
                          {item.bookingReference ?? "Ledger Entry"}
                        </span>
                        <Badge variant={getEntryBadgeVariant(item.entryType)}>
                          {item.entryType}
                        </Badge>
                      </div>
                      <dl className="grid grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <dt className="text-muted">Eligible</dt>
                          <dd className="font-semibold text-ink">
                            {item.eligibleBookingAmountBdt > 0
                              ? formatBdt(item.eligibleBookingAmountBdt)
                              : "—"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Rate</dt>
                          <dd className="font-semibold text-ink">
                            {item.entryType === "accrual"
                              ? `${item.commissionRate.toFixed(2)}%`
                              : "—"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Amount</dt>
                          <dd
                            className={`font-bold ${
                              item.commissionAmountBdt < 0
                                ? "text-lime"
                                : "text-ink"
                            }`}
                          >
                            {item.commissionAmountBdt < 0 ? "-" : ""}
                            {formatBdt(Math.abs(item.commissionAmountBdt))}
                          </dd>
                        </div>
                      </dl>
                      <p className="text-[11px] text-muted">
                        {formatDhakaDateTime(item.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="hidden overflow-x-auto sm:block">
                  <table className="min-w-full divide-y divide-line text-left text-xs">
                    <thead className="bg-paper font-semibold uppercase tracking-wide text-muted">
                      <tr>
                        <th className="whitespace-nowrap px-4 py-3">Date (Dhaka)</th>
                        <th className="whitespace-nowrap px-4 py-3">Booking Ref</th>
                        <th className="whitespace-nowrap px-4 py-3">Entry Type</th>
                        <th className="whitespace-nowrap px-4 py-3">Eligible Value</th>
                        <th className="whitespace-nowrap px-4 py-3">Locked Rate</th>
                        <th className="whitespace-nowrap px-4 py-3">Ledger Amount</th>
                        <th className="whitespace-nowrap px-4 py-3">Notes / Ref</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/70">
                      {ledger.map((item) => (
                        <tr key={item.id} className="hover:bg-paper/75">
                          <td className="whitespace-nowrap px-4 py-3 text-muted">
                            {formatDhakaDateTime(item.createdAt)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-ink">
                            {item.bookingReference ?? "—"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <Badge variant={getEntryBadgeVariant(item.entryType)}>
                              {item.entryType}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted">
                            {item.eligibleBookingAmountBdt > 0
                              ? formatBdt(item.eligibleBookingAmountBdt)
                              : "—"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted">
                            {item.entryType === "accrual"
                              ? `${item.commissionRate.toFixed(2)}%`
                              : "—"}
                          </td>
                          <td
                            className={`whitespace-nowrap px-4 py-3 font-bold ${
                              item.commissionAmountBdt < 0
                                ? "text-lime"
                                : "text-ink"
                            }`}
                      >
                        {item.commissionAmountBdt > 0 ? "+" : ""}
                        {formatBdt(item.commissionAmountBdt)}
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {item.settlementReference && (
                          <span className="mr-1.5 font-mono text-ink">
                            [{item.settlementReference}]
                          </span>
                        )}
                        {item.reason ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
