"use client";

import {
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Scale,
  ShieldAlert,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { EvidenceLinkButton } from "@/components/features/payments/evidence-link-button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PAYMENT_STATUS_LABELS } from "@/lib/config/constants";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import { PAYMENT_METHOD_LABELS } from "@/lib/validators/payment";
import type { PaymentRecordItem } from "@/services/payment.service";

interface AdminPaymentsReconciliationClientProps {
  payments: PaymentRecordItem[];
}

type FilterTab =
  | "all"
  | "flagged"
  | "unreconciled"
  | "discrepancy"
  | "matched";

export function AdminPaymentsReconciliationClient({
  payments,
}: AdminPaymentsReconciliationClientProps) {
  const router = useRouter();
  const [tab, setTab] = useState<FilterTab>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [recStatus, setRecStatus] = useState<
    "matched" | "discrepancy" | "waived"
  >("matched");
  const [recNotes, setRecNotes] = useState("");
  const [recoveringId, setRecoveringId] = useState<string | null>(null);
  const [recoverReason, setRecoverReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const flaggedCount = payments.filter((p) => p.fraudRiskLevel !== "none").length;
  const discrepancyCount = payments.filter(
    (p) => p.reconciliationStatus === "discrepancy",
  ).length;
  const matchedCount = payments.filter(
    (p) => p.reconciliationStatus === "matched",
  ).length;

  const filtered = payments.filter((p) => {
    if (tab === "flagged") return p.fraudRiskLevel !== "none";
    if (tab === "unreconciled") return p.reconciliationStatus === "pending";
    if (tab === "discrepancy") return p.reconciliationStatus === "discrepancy";
    if (tab === "matched") return p.reconciliationStatus === "matched";
    return true;
  });

  async function handleReconcile(paymentId: string) {
    if (recNotes.trim().length < 5) {
      setFeedback({
        type: "error",
        text: "Provide reconciliation notes (min 5 characters).",
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/payments/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentId,
          status: recStatus,
          notes: recNotes.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to save reconciliation.",
        });
        return;
      }
      setEditingId(null);
      setRecNotes("");
      setFeedback({
        type: "success",
        text: `Financial reconciliation recorded (${recStatus}) and logged immutably.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while saving reconciliation.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRecoverLatePayment(paymentId: string) {
    if (recoverReason.trim().length < 10) {
      setFeedback({
        type: "error",
        text: "Provide a detailed late-payment recovery reason (min 10 characters).",
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/bookings/recover-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentId,
          reason: recoverReason.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text:
            payload?.error?.message ??
            "Unable to recover late payment. Verify MFA and that the slot has not been re-booked.",
        });
        return;
      }
      setRecoveringId(null);
      setRecoverReason("");
      setFeedback({
        type: "success",
        text: "Late payment recovered and booking confirmed atomically (audit logged).",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while recovering late payment.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: "all", label: `All (${payments.length})` },
            { key: "flagged", label: `Fraud Flags (${flaggedCount})` },
            {
              key: "unreconciled",
              label: `Pending Reconciliation (${payments.filter((p) => p.reconciliationStatus === "pending").length})`,
            },
            { key: "discrepancy", label: `Discrepancies (${discrepancyCount})` },
            { key: "matched", label: `Matched (${matchedCount})` },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`min-h-9 rounded-lg border px-3 text-xs font-bold transition-colors cursor-pointer ${
              tab === item.key
                ? "border-accent bg-violet text-white"
                : "border-control bg-surface text-muted hover:border-accent hover:text-ink"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-control bg-paper p-10 text-center text-sm text-muted">
          No payment records match the selected reconciliation filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => {
            const amountText = formatBdtFromPaisa(
              parseNumericStringToPaisa(p.amountBdt.toFixed(2)),
            );
            const isEditing = editingId === p.id;

            return (
              <article
                key={p.id}
                className={`space-y-3 rounded-xl border p-4 text-xs ${
                  p.fraudRiskLevel === "high"
                    ? "border-rose-500/60 bg-rose-950/20"
                    : "border-line bg-surface"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">
                        {p.bookingReference}
                      </span>
                      <Badge
                        variant={
                          p.status === "verified" || p.status === "cash_received"
                            ? "success"
                            : p.status === "rejected"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {PAYMENT_STATUS_LABELS[p.status]}
                      </Badge>
                      <Badge variant="neutral">
                        {PAYMENT_METHOD_LABELS[p.paymentMethod]}
                      </Badge>
                      <Badge
                        variant={
                          p.reconciliationStatus === "matched"
                            ? "success"
                            : p.reconciliationStatus === "discrepancy"
                              ? "danger"
                              : "info"
                        }
                      >
                        <Scale className="h-3 w-3" aria-hidden="true" />
                        Reconciliation: {p.reconciliationStatus}
                      </Badge>
                      {p.fraudRiskLevel !== "none" ? (
                        <Badge
                          variant={
                            p.fraudRiskLevel === "high" ? "danger" : "warning"
                          }
                        >
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Fraud Risk: {p.fraudRiskLevel}
                        </Badge>
                      ) : null}
                    </div>

                    <p className="text-sm font-semibold text-ink">
                      {amountText} · {p.turfName}
                    </p>
                    <p className="text-muted">
                      Customer: <strong>{p.customerName}</strong> · Owner:{" "}
                      <strong>{p.ownerName}</strong> · Trx Ref:{" "}
                      <strong className="font-mono text-ink">
                        {p.transactionReference ?? "—"}
                      </strong>{" "}
                      · Submitted {formatDhakaDateTime(p.createdAt)}
                    </p>
                    {p.reconciliationNotes ? (
                      <p className="text-muted">
                        Reconciliation note: {p.reconciliationNotes}
                        {p.reconciledAt
                          ? ` (${formatDhakaDateTime(p.reconciledAt)})`
                          : ""}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {p.hasEvidence ? (
                      <EvidenceLinkButton paymentId={p.id} />
                    ) : null}
                    {p.bookingStatus === "expired" &&
                    p.status !== "verified" &&
                    p.status !== "cash_received" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setRecoveringId(recoveringId === p.id ? null : p.id);
                          setEditingId(null);
                          setRecoverReason("");
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Recover Late Payment
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditingId(isEditing ? null : p.id);
                        setRecoveringId(null);
                        setRecStatus(
                          p.reconciliationStatus === "discrepancy"
                            ? "discrepancy"
                            : "matched",
                        );
                        setRecNotes(p.reconciliationNotes ?? "");
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Reconcile
                    </Button>
                  </div>
                </div>

                {p.fraudFlags.length > 0 ? (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-2.5 text-rose-100 space-y-1">
                    <p className="flex items-center gap-1 font-bold text-rose-300">
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      Automated Fraud Flags
                    </p>
                    <ul className="list-disc pl-5 space-y-0.5 text-rose-200">
                      {p.fraudFlags.map((f, idx) => (
                        <li key={`${f.code}-${idx}`}>{f.message}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {recoveringId === p.id ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-amber-400/35 pt-3">
                    <input
                      type="text"
                      placeholder="Late-payment recovery justification (min 10 chars; requires MFA + unbooked slot)..."
                      value={recoverReason}
                      onChange={(e) => setRecoverReason(e.target.value)}
                      className="min-h-9 flex-1 rounded-lg border border-control bg-paper px-3 text-xs text-ink placeholder:text-control"
                    />
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleRecoverLatePayment(p.id)}
                    >
                      Confirm Recovery
                    </Button>
                  </div>
                ) : null}

                {isEditing ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-line/70 pt-3">
                    <select
                      value={recStatus}
                      onChange={(e) =>
                        setRecStatus(
                          e.target.value as "matched" | "discrepancy" | "waived",
                        )
                      }
                      className="min-h-9 rounded-lg border border-control bg-paper px-2.5 text-xs text-ink"
                    >
                      <option value="matched">Matched (Verified Clean)</option>
                      <option value="discrepancy">
                        Discrepancy (Investigate / Hold)
                      </option>
                      <option value="waived">Waived (Reviewed)</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Reconciliation audit notes (min 5 chars)..."
                      value={recNotes}
                      onChange={(e) => setRecNotes(e.target.value)}
                      className="min-h-9 flex-1 rounded-lg border border-control bg-paper px-3 text-xs text-ink placeholder:text-control"
                    />
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleReconcile(p.id)}
                    >
                      Save Reconciliation
                    </Button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
