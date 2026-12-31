"use client";

import {
  CheckCircle2,
  Clock,
  History,
  Phone,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BOOKING_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@/lib/config/constants";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { BookingListItem } from "@/services/booking.service";

interface OwnerBookingsClientProps {
  bookings: BookingListItem[];
}

export function OwnerBookingsClient({ bookings }: OwnerBookingsClientProps) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const pendingRequests = bookings.filter(
    (b) => b.status === "pending_owner_approval",
  );
  const cancellationQueue = bookings.filter(
    (b) => b.status === "cancellation_requested" && b.pendingCancellation,
  );
  const otherBookings = bookings.filter(
    (b) =>
      b.status !== "pending_owner_approval" &&
      b.status !== "cancellation_requested",
  );

  async function handleRespond(
    booking: BookingListItem,
    decision: "accept" | "reject",
  ) {
    let reason: string | undefined;
    if (decision === "reject") {
      const input = window.prompt(
        `Provide rejection reason for ${booking.bookingReference} (min 5 chars):`,
      );
      if (!input || input.trim().length < 5) return;
      reason = input.trim();
    }

    setBusyId(booking.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/bookings/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: booking.id, decision, reason }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Unable to update booking.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text:
          decision === "accept"
            ? `Accepted ${booking.bookingReference}. Customer has been notified to submit payment.`
            : `Rejected ${booking.bookingReference}. Slot hold released.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while updating booking request.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancellationDecision(
    cancellationRequestId: string,
    decision: "approve" | "reject",
    bookingRef: string,
  ) {
    const notes =
      window.prompt(
        `Optional note for ${decision === "approve" ? "approving" : "rejecting"} cancellation of ${bookingRef}:`,
      ) ?? undefined;

    setBusyId(cancellationRequestId);
    setFeedback(null);
    try {
      const res = await fetch("/api/bookings/cancellation-decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cancellationRequestId,
          decision,
          notes: notes?.trim() || undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Unable to review cancellation.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Cancellation request for ${bookingRef} ${decision === "approve" ? "approved" : "declined"}.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while reviewing cancellation request.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkCompleted(booking: BookingListItem) {
    setBusyId(booking.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/bookings/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: booking.id }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Unable to complete booking.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Booking ${booking.bookingReference} marked completed.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while marking booking completed.",
      });
    } finally {
      setBusyId(null);
    }
  }

  function renderBookingCard(booking: BookingListItem) {
    const priceLabel = formatBdtFromPaisa(
      parseNumericStringToPaisa(booking.priceSnapshotBdt.toFixed(2)),
    );
    const isExpanded = expandedId === booking.id;

    return (
      <article
        key={booking.id}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-slate-900">
                {booking.bookingReference}
              </span>
              <Badge
                variant={
                  booking.status === "confirmed" ||
                  booking.status === "completed"
                    ? "success"
                    : booking.status === "rejected" ||
                        booking.status === "cancelled" ||
                        booking.status === "expired"
                      ? "danger"
                      : "warning"
                }
              >
                {BOOKING_STATUS_LABELS[booking.status]}
              </Badge>
              <Badge variant="neutral">
                Payment: {PAYMENT_STATUS_LABELS[booking.paymentStatus]}
              </Badge>
            </div>

            <p className="text-sm font-semibold text-slate-900">
              {booking.turfName} ·{" "}
              <span className="text-emerald-800">{priceLabel}</span>
            </p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                {formatDhakaDateTime(booking.slotStart)} →{" "}
                {formatDhakaDateTime(booking.slotEnd, {
                  year: undefined,
                  month: undefined,
                  day: undefined,
                })}
              </span>
              <span>
                Customer: <strong>{booking.customerName}</strong> (
                {booking.customerEmail})
              </span>
              {booking.customerPhone ? (
                <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                  <Phone className="h-3 w-3" aria-hidden="true" />
                  {booking.customerPhone}
                </span>
              ) : null}
            </p>

            {booking.customerNotes ? (
              <p className="text-xs text-slate-700">
                Customer note: <em>{booking.customerNotes}</em>
              </p>
            ) : null}

            {booking.status === "pending_owner_approval" &&
            booking.ownerResponseDeadlineAt ? (
              <p className="text-xs font-medium text-amber-800">
                Respond before:{" "}
                {formatDhakaDateTime(booking.ownerResponseDeadlineAt)}
              </p>
            ) : null}

            {booking.pendingCancellation ? (
              <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                Cancellation reason: {booking.pendingCancellation.reason}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {booking.status === "pending_owner_approval" ? (
              <>
                <Button
                  size="sm"
                  disabled={busyId === booking.id}
                  onClick={() => void handleRespond(booking, "accept")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyId === booking.id}
                  onClick={() => void handleRespond(booking, "reject")}
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Reject
                </Button>
              </>
            ) : null}

            {booking.status === "cancellation_requested" &&
            booking.pendingCancellation ? (
              <>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyId === booking.pendingCancellation.id}
                  onClick={() =>
                    void handleCancellationDecision(
                      booking.pendingCancellation!.id,
                      "approve",
                      booking.bookingReference,
                    )
                  }
                >
                  Approve Cancellation
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyId === booking.pendingCancellation.id}
                  onClick={() =>
                    void handleCancellationDecision(
                      booking.pendingCancellation!.id,
                      "reject",
                      booking.bookingReference,
                    )
                  }
                >
                  Decline Cancellation
                </Button>
              </>
            ) : null}

            {booking.status === "confirmed" ? (
              <Button
                size="sm"
                disabled={busyId === booking.id}
                onClick={() => void handleMarkCompleted(booking)}
              >
                Mark Completed
              </Button>
            ) : null}

            <Button
              size="sm"
              variant="ghost"
              onClick={() => setExpandedId(isExpanded ? null : booking.id)}
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              History ({booking.statusHistory.length})
            </Button>
          </div>
        </div>

        {isExpanded ? (
          <div className="border-t border-slate-100 pt-3">
            <ul className="space-y-1.5">
              {booking.statusHistory.map((h) => (
                <li
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-1.5 text-xs"
                >
                  <span>
                    <strong>{BOOKING_STATUS_LABELS[h.toStatus]}</strong>
                    {h.reason ? ` — ${h.reason}` : ""}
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
        <h2 className="text-sm font-bold uppercase tracking-wide text-amber-800">
          Incoming Booking Requests ({pendingRequests.length})
        </h2>
        {pendingRequests.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
            No pending requests awaiting your response right now.
          </p>
        ) : (
          <div className="space-y-3">{pendingRequests.map(renderBookingCard)}</div>
        )}
      </section>

      {cancellationQueue.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-red-800">
            Pending Cancellation Requests ({cancellationQueue.length})
          </h2>
          <div className="space-y-3">{cancellationQueue.map(renderBookingCard)}</div>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">
          Active &amp; Historical Bookings ({otherBookings.length})
        </h2>
        {otherBookings.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
            Accepted, confirmed, completed, and expired bookings will appear here.
          </p>
        ) : (
          <div className="space-y-3">{otherBookings.map(renderBookingCard)}</div>
        )}
      </section>
    </div>
  );
}
