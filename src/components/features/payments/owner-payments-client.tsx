"use client";

import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  FileQuestion,
  History,
  ShieldAlert,
  XCircle,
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

interface OwnerPaymentsClientProps {
  payments: PaymentRecordItem[];
}

interface PendingConfirmState {
  paymentId: string;
  action: "verify" | "mark_cash_received" | "reject" | "request_evidence";
  attested: boolean;
  notes: string;
}

export function OwnerPaymentsClient({ payments }: OwnerPaymentsClientProps) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeConfirm, setActiveConfirm] =
    useState<PendingConfirmState | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const pendingQueue = payments.filter(
    (p) =>
      p.status === "verification_pending" ||
      p.status === "evidence_submitted" ||
      p.status === "cash_pending",
  );
  const historyList = payments.filter(
    (p) =>
      p.status !== "verification_pending" &&
      p.status !== "evidence_submitted" &&
      p.status !== "cash_pending",
  );

  function openConfirmation(
    payment: PaymentRecordItem,
    action: PendingConfirmState["action"],
  ) {
    setFeedback(null);
    setActiveConfirm({
      paymentId: payment.id,
      action,
      attested: false,
      notes: "",
    });
  }

  async function submitConfirmedAction(payment: PaymentRecordItem) {
    if (!activeConfirm || activeConfirm.paymentId !== payment.id) return;
    const { action, attested, notes } = activeConfirm;
    const trimmedNotes = notes.trim();

    if (action === "verify" || action === "mark_cash_received") {
      if (!attested) {
        setFeedback({
          type: "error",
          text: "Confirm the attestation box before verifying receipt of funds.",
        });
        return;
      }
      if (payment.fraudRiskLevel === "high" && trimmedNotes.length < 10) {
        setFeedback({
          type: "error",
          text: "This payment has high-risk fraud flags. Enter a written statement verification note (min 10 chars) confirming actual funds arrived in your account.",
        });
        return;
      }
    } else if (trimmedNotes.length < 5) {
      setFeedback({
        type: "error",
        text: "Provide a clear reason or note of at least 5 characters.",
      });
      return;
    }

    setBusyId(payment.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentId: payment.id,
          action,
          notes: trimmedNotes || undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Payment verification action failed.",
        });
        return;
      }

      const commissionSuffix =
        payload.data?.commissionRateSnapshot !== null &&
        payload.data?.commissionRateSnapshot !== undefined
          ? ` (commission accrued at ${payload.data.commissionRateSnapshot}%)`
          : " (commission accrues upon session completion)";

      const successText =
        action === "verify"
          ? `Payment verified for ${payment.bookingReference}. Booking is now confirmed${commissionSuffix}.`
          : action === "mark_cash_received"
            ? `Cash payment marked received for ${payment.bookingReference}. Booking confirmed.`
            : action === "reject"
              ? `Payment rejected for ${payment.bookingReference}. Customer notified to resubmit.`
              : `Additional supporting evidence requested from customer for ${payment.bookingReference}.`;

      setActiveConfirm(null);
      setFeedback({ type: "success", text: successText });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while processing payment verification.",
      });
    } finally {
      setBusyId(null);
    }
  }

  function renderCard(payment: PaymentRecordItem) {
    const amountText = formatBdtFromPaisa(
      parseNumericStringToPaisa(payment.amountBdt.toFixed(2)),
    );
    const isExpanded = expandedId === payment.id;
    const isConfirming = activeConfirm?.paymentId === payment.id;
    const isPendingDigital =
      payment.status === "verification_pending" ||
      payment.status === "evidence_submitted";
    const isCashPending = payment.status === "cash_pending";
    const hasFlags = payment.fraudFlags.length > 0;

    return (
      <article
        key={payment.id}
        className={`rounded-xl border p-5 shadow-xs space-y-3 ${
          payment.fraudRiskLevel === "high"
            ? "border-rose-500/60 bg-rose-950/20"
            : payment.fraudRiskLevel === "medium"
              ? "border-amber-400/50 bg-surface"
              : "border-line bg-surface"
        }`}
      >
        {hasFlags ? (
          <div className="rounded-lg border border-rose-500/50 bg-rose-950/50 p-3 text-xs text-rose-100 space-y-1">
            <p className="flex items-center gap-1.5 font-extrabold uppercase tracking-wide text-rose-300">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              Fraud Risk Alert ({payment.fraudRiskLevel.toUpperCase()}) — Do Not
              Trust Screenshot Alone
            </p>
            <ul className="list-disc pl-5 space-y-0.5 text-rose-200">
              {payment.fraudFlags.map((flag, idx) => (
                <li key={`${flag.code}-${idx}`}>{flag.message}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-ink">
                {payment.bookingReference}
              </span>
              <Badge
                variant={
                  payment.status === "verified" ||
                  payment.status === "cash_received"
                    ? "success"
                    : payment.status === "rejected"
                      ? "danger"
                      : "warning"
                }
              >
                {PAYMENT_STATUS_LABELS[payment.status]}
              </Badge>
              <Badge variant="neutral">
                {PAYMENT_METHOD_LABELS[payment.paymentMethod]}
              </Badge>
              {payment.fraudRiskLevel !== "none" ? (
                <Badge
                  variant={
                    payment.fraudRiskLevel === "high" ? "danger" : "warning"
                  }
                >
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  {payment.fraudRiskLevel === "high"
                    ? "Duplicate / High Risk"
                    : "Review Flagged"}
                </Badge>
              ) : null}
            </div>

            <p className="text-sm font-semibold text-ink">
              {amountText} · {payment.turfName}{" "}
              <span className="text-xs font-normal text-muted">
                (Customer: {payment.customerName})
              </span>
            </p>
            <p className="text-xs text-muted">
              Trx Ref:{" "}
              <strong className="font-mono text-ink">
                {payment.transactionReference ?? "N/A"}
              </strong>{" "}
              · Submitted: {formatDhakaDateTime(payment.createdAt)}
            </p>
            {payment.rejectionReason ? (
              <p className="text-xs font-medium text-rose-300">
                Rejection reason: {payment.rejectionReason}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {payment.hasEvidence ? (
              <EvidenceLinkButton paymentId={payment.id} />
            ) : null}

            {isPendingDigital ? (
              <>
                <Button
                  size="sm"
                  disabled={busyId === payment.id}
                  onClick={() => openConfirmation(payment, "verify")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Verify &amp; Confirm
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyId === payment.id}
                  onClick={() => openConfirmation(payment, "request_evidence")}
                >
                  <FileQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                  More Evidence
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyId === payment.id}
                  onClick={() => openConfirmation(payment, "reject")}
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Reject
                </Button>
              </>
            ) : null}

            {isCashPending ? (
              <>
                <Button
                  size="sm"
                  disabled={busyId === payment.id}
                  onClick={() =>
                    openConfirmation(payment, "mark_cash_received")
                  }
                >
                  <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark Cash Received
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyId === payment.id}
                  onClick={() => openConfirmation(payment, "reject")}
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Reject
                </Button>
              </>
            ) : null}

            <Button
              size="sm"
              variant="ghost"
              onClick={() => setExpandedId(isExpanded ? null : payment.id)}
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Immutable Log ({payment.verificationHistory.length})
            </Button>
          </div>
        </div>

        {/* Booking-specific confirmation panel (replaces blind window.confirm) */}
        {isConfirming && activeConfirm ? (
          <div className="space-y-3 rounded-xl border border-accent/50 bg-paper p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-accent">
                Booking-Specific Confirmation — {payment.bookingReference}
              </h3>
              <button
                type="button"
                onClick={() => setActiveConfirm(null)}
                className="text-xs font-semibold text-muted hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div className="grid gap-2 rounded-lg border border-line bg-surface p-3 text-xs sm:grid-cols-3">
              <div>
                <span className="text-muted">Booking Ref:</span>
                <p className="font-mono font-bold text-ink">
                  {payment.bookingReference}
                </p>
              </div>
              <div>
                <span className="text-muted">Expected Amount:</span>
                <p className="font-bold text-lime">{amountText}</p>
              </div>
              <div>
                <span className="text-muted">Submitted Trx Ref:</span>
                <p className="font-mono font-bold text-ink">
                  {payment.transactionReference ?? "Cash at Venue"}
                </p>
              </div>
            </div>

            {activeConfirm.action === "verify" ||
            activeConfirm.action === "mark_cash_received" ? (
              <label className="flex items-start gap-2.5 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeConfirm.attested}
                  onChange={(e) =>
                    setActiveConfirm((prev) =>
                      prev ? { ...prev, attested: e.target.checked } : prev,
                    )
                  }
                  className="mt-0.5 h-4 w-4 rounded border-control accent-violet"
                />
                <span>
                  {activeConfirm.action === "mark_cash_received" ? (
                    <>
                      I personally collected{" "}
                      <strong>{amountText} in cash</strong> at the venue for{" "}
                      <strong className="font-mono">
                        {payment.bookingReference}
                      </strong>
                      .
                    </>
                  ) : (
                    <>
                      I personally checked my{" "}
                      <strong>
                        {PAYMENT_METHOD_LABELS[payment.paymentMethod]} account
                        statement
                      </strong>{" "}
                      and confirmed receipt of <strong>{amountText}</strong>{" "}
                      (Ref:{" "}
                      <strong className="font-mono">
                        {payment.transactionReference ?? "N/A"}
                      </strong>
                      ). I understand uploaded screenshots are supporting
                      evidence only, never proof of payment.
                    </>
                  )}
                </span>
              </label>
            ) : null}

            <div className="space-y-1">
              <label
                htmlFor={`verify-notes-${payment.id}`}
                className="block text-xs font-bold text-muted"
              >
                {activeConfirm.action === "reject"
                  ? "Rejection reason (required, min 5 chars)"
                  : activeConfirm.action === "request_evidence"
                    ? "What additional supporting evidence is needed? (required, min 5 chars)"
                    : payment.fraudRiskLevel === "high"
                      ? "Statement verification note (REQUIRED for flagged payment, min 10 chars)"
                      : "Statement verification note (optional, recorded in immutable audit log)"}
              </label>
              <input
                id={`verify-notes-${payment.id}`}
                type="text"
                maxLength={500}
                placeholder={
                  activeConfirm.action === "reject"
                    ? "e.g. TrxID not found in bKash merchant statement"
                    : activeConfirm.action === "request_evidence"
                      ? "e.g. Please share sender last 4 digits and SMS timestamp"
                      : "e.g. Verified credit in bKash app at 7:40 PM"
                }
                value={activeConfirm.notes}
                onChange={(e) =>
                  setActiveConfirm((prev) =>
                    prev ? { ...prev, notes: e.target.value } : prev,
                  )
                }
                className="min-h-10 w-full rounded-lg border border-control bg-surface px-3 text-xs text-ink placeholder:text-control focus:border-accent focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setActiveConfirm(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant={
                  activeConfirm.action === "reject" ? "danger" : "primary"
                }
                disabled={busyId === payment.id}
                onClick={() => void submitConfirmedAction(payment)}
              >
                {activeConfirm.action === "verify"
                  ? "Confirm Receipt & Verify Booking"
                  : activeConfirm.action === "mark_cash_received"
                    ? "Confirm Cash Collected"
                    : activeConfirm.action === "reject"
                      ? "Reject Submission"
                      : "Send Evidence Request"}
              </Button>
            </div>
          </div>
        ) : null}

        {isExpanded ? (
          <div className="border-t border-line/70 pt-3">
            <ul className="space-y-1.5">
              {payment.verificationHistory.map((h) => (
                <li
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded bg-paper px-3 py-1.5 text-xs"
                >
                  <span>
                    <strong className="capitalize">
                      {h.action.replaceAll("_", " ")}
                    </strong>{" "}
                    ({PAYMENT_STATUS_LABELS[h.toStatus]})
                    {h.notes ? ` — ${h.notes}` : ""}
                  </span>
                  <span className="text-muted">
                    {formatDhakaDateTime(h.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </article>
    );
  }

  return (
    <div className="space-y-8">
      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-amber-200">
            Awaiting Your Verification ({pendingQueue.length})
          </h2>
          <p className="text-xs text-muted">
            Always verify actual receipt directly in your bKash, Nagad, or Bank
            account statement before confirming. Customer screenshots are
            supporting evidence only — never proof that money was received.
          </p>
        </div>
        {pendingQueue.length === 0 ? (
          <p className="rounded-xl border border-dashed border-control bg-paper p-6 text-sm text-muted">
            No customer payment submissions pending verification right now.
          </p>
        ) : (
          <div className="space-y-3">{pendingQueue.map(renderCard)}</div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
          Verified &amp; Historical Payment Records ({historyList.length})
        </h2>
        {historyList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-control bg-paper p-6 text-sm text-muted">
            Verified, rejected, and cash-received records will appear here with
            immutable verification history.
          </p>
        ) : (
          <div className="space-y-3">{historyList.map(renderCard)}</div>
        )}
      </section>
    </div>
  );
}
