"use client";

import {
  Banknote,
  CheckCircle2,
  FileQuestion,
  History,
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

export function OwnerPaymentsClient({ payments }: OwnerPaymentsClientProps) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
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

  async function handleAction(
    payment: PaymentRecordItem,
    action: "verify" | "reject" | "request_evidence" | "mark_cash_received",
  ) {
    let notes: string | undefined;

    if (action === "reject" || action === "request_evidence") {
      const promptMsg =
        action === "reject"
          ? `Provide rejection reason for ${payment.bookingReference} (min 5 chars):`
          : `Describe the additional payment evidence needed for ${payment.bookingReference} (min 5 chars):`;
      const input = window.prompt(promptMsg);
      if (!input || input.trim().length < 5) return;
      notes = input.trim();
    } else {
      const ok = window.confirm(
        action === "mark_cash_received"
          ? `Confirm you have received cash (${formatBdtFromPaisa(parseNumericStringToPaisa(payment.amountBdt.toFixed(2)))}) for ${payment.bookingReference}?`
          : `Confirm you verified receipt of ${formatBdtFromPaisa(parseNumericStringToPaisa(payment.amountBdt.toFixed(2)))} (Ref: ${payment.transactionReference ?? "N/A"}) for ${payment.bookingReference}?`,
      );
      if (!ok) return;
    }

    setBusyId(payment.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId: payment.id, action, notes }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Payment verification action failed.",
        });
        return;
      }

      const successText =
        action === "verify"
          ? `Payment verified for ${payment.bookingReference}. Booking is now confirmed (commission accrued at ${payload.data.commissionRateSnapshot}%).`
          : action === "mark_cash_received"
            ? `Cash payment marked received for ${payment.bookingReference}. Booking confirmed.`
            : action === "reject"
              ? `Payment rejected for ${payment.bookingReference}. Customer notified to resubmit.`
              : `Additional evidence requested from customer for ${payment.bookingReference}.`;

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
    const isPendingDigital =
      payment.status === "verification_pending" ||
      payment.status === "evidence_submitted";
    const isCashPending = payment.status === "cash_pending";

    return (
      <article
        key={payment.id}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-slate-900">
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
            </div>

            <p className="text-sm font-semibold text-slate-900">
              {amountText} · {payment.turfName}{" "}
              <span className="text-xs font-normal text-slate-500">
                (Customer: {payment.customerName})
              </span>
            </p>
            <p className="text-xs text-slate-600">
              Trx Ref:{" "}
              <strong className="font-mono">
                {payment.transactionReference ?? "N/A"}
              </strong>{" "}
              · Submitted: {formatDhakaDateTime(payment.createdAt)}
            </p>
            {payment.rejectionReason ? (
              <p className="text-xs font-medium text-red-700">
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
                  onClick={() => void handleAction(payment, "verify")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Verify &amp; Confirm
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyId === payment.id}
                  onClick={() => void handleAction(payment, "request_evidence")}
                >
                  <FileQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                  More Evidence
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyId === payment.id}
                  onClick={() => void handleAction(payment, "reject")}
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
                    void handleAction(payment, "mark_cash_received")
                  }
                >
                  <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark Cash Received
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyId === payment.id}
                  onClick={() => void handleAction(payment, "reject")}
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
              Audit ({payment.verificationHistory.length})
            </Button>
          </div>
        </div>

        {isExpanded ? (
          <div className="border-t border-slate-100 pt-3">
            <ul className="space-y-1.5">
              {payment.verificationHistory.map((h) => (
                <li
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 px-3 py-1.5 text-xs"
                >
                  <span>
                    <strong className="capitalize">
                      {h.action.replaceAll("_", " ")}
                    </strong>{" "}
                    ({PAYMENT_STATUS_LABELS[h.toStatus]})
                    {h.notes ? ` — ${h.notes}` : ""}
                  </span>
                  <span className="text-slate-500">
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
          <h2 className="text-sm font-bold uppercase tracking-wide text-amber-800">
            Awaiting Your Verification ({pendingQueue.length})
          </h2>
          <p className="text-xs text-slate-500">
            Confirm actual receipt in your bKash/Nagad/Bank account before
            clicking Verify. Screenshots alone are never automatic proof.
          </p>
        </div>
        {pendingQueue.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
            No customer payment submissions pending verification right now.
          </p>
        ) : (
          <div className="space-y-3">{pendingQueue.map(renderCard)}</div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">
          Verified &amp; Historical Payment Records ({historyList.length})
        </h2>
        {historyList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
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
