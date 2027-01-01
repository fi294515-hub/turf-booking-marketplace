"use client";

import Link from "next/link";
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
import {
  DISPUTE_CATEGORY_LABELS,
  type DisputeCategory,
} from "@/lib/validators/experience";
import type { BookingListItem } from "@/services/booking.service";
import type {
  DisputeItem,
  RefundRequestItem,
} from "@/services/disputes-refunds.service";

interface CustomerSupportClientProps {
  bookings: BookingListItem[];
  refunds: RefundRequestItem[];
  disputes: DisputeItem[];
  preselectedBookingId?: string;
}

function formatBdt(amount: number): string {
  return formatBdtFromPaisa(parseNumericStringToPaisa(amount.toFixed(2)));
}

export function CustomerSupportClient({
  bookings,
  refunds,
  disputes,
  preselectedBookingId,
}: CustomerSupportClientProps) {
  const router = useRouter();
  const eligibleRefundBookings = bookings.filter((b) =>
    [
      "verified",
      "cash_received",
      "verification_pending",
      "evidence_submitted",
    ].includes(b.paymentStatus),
  );

  const initialRefundBooking =
    eligibleRefundBookings.find((b) => b.id === preselectedBookingId) ??
    eligibleRefundBookings[0];

  const [refundBookingId, setRefundBookingId] = useState(
    initialRefundBooking?.id ?? "",
  );
  const [refundAmount, setRefundAmount] = useState(
    initialRefundBooking
      ? initialRefundBooking.priceSnapshotBdt.toFixed(2)
      : "",
  );
  const [refundReason, setRefundReason] = useState("");
  const [submittingRefund, setSubmittingRefund] = useState(false);

  const [disputeBookingId, setDisputeBookingId] = useState(
    bookings.find((b) => b.id === preselectedBookingId)?.id ??
      bookings[0]?.id ??
      "",
  );
  const [disputeCategory, setDisputeCategory] =
    useState<DisputeCategory>("general");
  const [disputeSubject, setDisputeSubject] = useState("");
  const [disputeDescription, setDisputeDescription] = useState("");
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleRefundSubmit(e: FormEvent) {
    e.preventDefault();
    if (!refundBookingId) return;
    setSubmittingRefund(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: refundBookingId,
          amountBdt: refundAmount,
          reason: refundReason,
        }),
      });
      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      if (!response.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to submit refund request.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: "Refund request submitted. Refunds are reviewed according to the published cancellation & refund policy.",
      });
      setRefundReason("");
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error." });
    } finally {
      setSubmittingRefund(false);
    }
  }

  async function handleDisputeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!disputeBookingId) return;
    setSubmittingDispute(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/disputes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: disputeBookingId,
          category: disputeCategory,
          subject: disputeSubject,
          description: disputeDescription,
        }),
      });
      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      if (!response.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to open dispute.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: "Dispute opened. The turf owner and platform administrators have been notified.",
      });
      setDisputeSubject("");
      setDisputeDescription("");
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error." });
    } finally {
      setSubmittingDispute(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-line bg-paper p-4 text-xs text-muted">
        Because customers pay turf owners directly, refund requests and booking
        disputes are reviewed by platform administrators against our{" "}
        <Link
          href="/cancellation-policy"
          className="font-semibold text-lime underline"
        >
          Cancellation &amp; Refund Policy
        </Link>
        . No automatic refund guarantee is implied.
      </div>

      {feedback && <Alert variant={feedback.type}>{feedback.text}</Alert>}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Request Refund */}
        <section className="rounded-xl border border-line bg-surface p-5 shadow-xs">
          <h2 className="text-base font-semibold text-ink">
            Request a Direct Payment Refund
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Available for bookings with a submitted or verified customer payment.
          </p>

          <form onSubmit={handleRefundSubmit} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="refund-booking"
                className="mb-1.5 block text-xs font-medium text-muted"
              >
                Booking
              </label>
              <select
                id="refund-booking"
                value={refundBookingId}
                onChange={(e) => {
                  const id = e.target.value;
                  setRefundBookingId(id);
                  const bk = eligibleRefundBookings.find((b) => b.id === id);
                  if (bk) setRefundAmount(bk.priceSnapshotBdt.toFixed(2));
                }}
                className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              >
                {eligibleRefundBookings.length === 0 ? (
                  <option value="">No eligible paid bookings</option>
                ) : (
                  eligibleRefundBookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bookingReference} — {b.turfName} (
                      {formatBdt(b.priceSnapshotBdt)})
                    </option>
                  ))
                )}
              </select>
            </div>

            <Input
              id="refund-amount"
              label="Requested Amount (BDT)"
              type="number"
              step="0.01"
              min="1"
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
            />

            <div>
              <label
                htmlFor="refund-reason"
                className="mb-1.5 block text-xs font-medium text-muted"
              >
                Reason
              </label>
              <textarea
                id="refund-reason"
                required
                minLength={10}
                rows={3}
                placeholder="Explain why you are requesting a refund and include your bKash/Nagad return details if applicable."
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                className="w-full rounded-lg border border-control px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <Button
              type="submit"
              size="sm"
              disabled={submittingRefund || eligibleRefundBookings.length === 0}
            >
              {submittingRefund ? "Submitting..." : "Submit Refund Request"}
            </Button>
          </form>
        </section>

        {/* Open Dispute */}
        <section className="rounded-xl border border-line bg-surface p-5 shadow-xs">
          <h2 className="text-base font-semibold text-ink">
            Open a Booking Dispute
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Report payment disagreements, facility issues, or unfulfilled
            sessions for administrator mediation.
          </p>

          <form onSubmit={handleDisputeSubmit} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="dispute-booking"
                className="mb-1.5 block text-xs font-medium text-muted"
              >
                Booking
              </label>
              <select
                id="dispute-booking"
                value={disputeBookingId}
                onChange={(e) => setDisputeBookingId(e.target.value)}
                className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              >
                {bookings.length === 0 ? (
                  <option value="">No bookings yet</option>
                ) : (
                  bookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bookingReference} — {b.turfName} ({b.status})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="dispute-category"
                className="mb-1.5 block text-xs font-medium text-muted"
              >
                Issue Category
              </label>
              <select
                id="dispute-category"
                value={disputeCategory}
                onChange={(e) =>
                  setDisputeCategory(e.target.value as DisputeCategory)
                }
                className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              >
                {(
                  Object.entries(DISPUTE_CATEGORY_LABELS) as [
                    DisputeCategory,
                    string,
                  ][]
                ).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <Input
              id="dispute-subject"
              label="Subject"
              type="text"
              required
              minLength={5}
              placeholder="e.g. Turf double-booked on arrival / payment not acknowledged"
              value={disputeSubject}
              onChange={(e) => setDisputeSubject(e.target.value)}
            />

            <div>
              <label
                htmlFor="dispute-desc"
                className="mb-1.5 block text-xs font-medium text-muted"
              >
                Full Details
              </label>
              <textarea
                id="dispute-desc"
                required
                minLength={15}
                rows={3}
                placeholder="Provide clear dates, times, and any transaction references."
                value={disputeDescription}
                onChange={(e) => setDisputeDescription(e.target.value)}
                className="w-full rounded-lg border border-control px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={submittingDispute || bookings.length === 0}
            >
              {submittingDispute ? "Opening..." : "Open Dispute Case"}
            </Button>
          </form>
        </section>
      </div>

      {/* Existing Refund Requests */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">
          My Refund Requests ({refunds.length})
        </h2>
        {refunds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-control bg-paper p-6 text-center text-xs text-muted">
            No refund requests submitted.
          </div>
        ) : (
          <div className="space-y-2.5">
            {refunds.map((r) => (
              <article
                key={r.id}
                className="rounded-xl border border-line bg-surface p-4 shadow-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-ink">
                      {r.bookingReference}
                    </span>
                    <span className="text-xs font-semibold text-ink">
                      {formatBdt(r.amountBdt)}
                    </span>
                    <Badge
                      variant={
                        r.status === "processed" || r.status === "approved"
                          ? "success"
                          : r.status === "rejected"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {r.status}
                    </Badge>
                  </div>
                  <span className="text-[11px] text-muted">
                    {formatDhakaDateTime(r.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-muted">{r.reason}</p>
                {r.resolutionNotes && (
                  <p className="rounded bg-paper px-2.5 py-1.5 text-xs text-muted">
                    <strong>Admin Decision:</strong> {r.resolutionNotes}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Existing Disputes */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">
          My Dispute Cases ({disputes.length})
        </h2>
        {disputes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-control bg-paper p-6 text-center text-xs text-muted">
            No dispute cases opened.
          </div>
        ) : (
          <div className="space-y-3">
            {disputes.map((d) => (
              <article
                key={d.id}
                className="rounded-xl border border-line bg-surface p-4 shadow-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-ink">
                      {d.bookingReference}
                    </span>
                    <span className="text-sm font-semibold text-ink">
                      {d.subject}
                    </span>
                    <Badge
                      variant={
                        d.status === "resolved" || d.status === "closed"
                          ? "success"
                          : "warning"
                      }
                    >
                      {d.status.replaceAll("_", " ")}
                    </Badge>
                  </div>
                  <span className="text-[11px] text-muted">
                    {formatDhakaDateTime(d.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-muted">{d.description}</p>
                {d.ownerResponse && (
                  <div className="rounded-lg border border-line bg-paper p-2.5 text-xs text-muted">
                    <strong>Turf Owner Response:</strong> {d.ownerResponse}
                  </div>
                )}
                {d.resolution && (
                  <div className="rounded-lg border border-lime/35 bg-lime/10 p-2.5 text-xs text-ink">
                    <strong>Admin Resolution:</strong> {d.resolution}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
