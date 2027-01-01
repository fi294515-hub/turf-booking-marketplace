"use client";

import {
  Ban,
  CalendarDays,
  Clock,
  History,
  Phone,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { SubmitPaymentForm } from "@/components/features/payments/submit-payment-form";
import { WriteReviewForm } from "@/components/features/reviews/write-review-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BOOKING_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@/lib/config/constants";
import { cn } from "@/lib/utils/cn";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { BookingListItem } from "@/services/booking.service";
import type { BookingStatus } from "@/types/domain";

interface CustomerBookingsClientProps {
  bookings: BookingListItem[];
  createdReference?: string;
  cashAtVenueEnabled: boolean;
  reviewedBookingIds?: string[];
}

function bookingBadgeVariant(
  status: BookingStatus,
): "success" | "warning" | "danger" | "info" | "neutral" {
  switch (status) {
    case "confirmed":
    case "completed":
      return "success";
    case "pending_owner_approval":
    case "accepted_awaiting_payment":
    case "payment_verification_pending":
    case "cancellation_requested":
      return "warning";
    case "rejected":
    case "cancelled":
    case "expired":
    case "disputed":
    case "no_show":
      return "danger";
    default:
      return "neutral";
  }
}

export function CustomerBookingsClient({
  bookings,
  createdReference,
  cashAtVenueEnabled,
  reviewedBookingIds = [],
}: CustomerBookingsClientProps) {
  const reviewedSet = new Set(reviewedBookingIds);
  const router = useRouter();
  const [filter, setFilter] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const filtered = bookings.filter((b) => {
    if (filter === "all") return true;
    if (filter === "pending")
      return (
        b.status === "pending_owner_approval" ||
        b.status === "accepted_awaiting_payment" ||
        b.status === "payment_verification_pending" ||
        b.status === "cancellation_requested" ||
        b.status === "disputed"
      );
    if (filter === "confirmed") return b.status === "confirmed";
    if (filter === "completed") return b.status === "completed";
    if (filter === "closed")
      return (
        b.status === "cancelled" ||
        b.status === "rejected" ||
        b.status === "expired" ||
        b.status === "no_show"
      );
    return true;
  });

  async function handleCancel(booking: BookingListItem) {
    const isDirect =
      booking.status === "pending_owner_approval" ||
      booking.status === "accepted_awaiting_payment";
    const reason = window.prompt(
      isDirect
        ? `Enter reason to cancel ${booking.bookingReference} (min 5 chars):`
        : `Enter reason to request cancellation for ${booking.bookingReference} (min 5 chars):`,
    );
    if (reason === null) return;
    if (reason.trim().length < 5) {
      setFeedback({
        type: "error",
        text: "Please enter a cancellation reason of at least 5 characters.",
      });
      return;
    }

    setBusyId(booking.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/bookings/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: booking.id, reason: reason.trim() }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Unable to process cancellation.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text:
          payload.data.status === "cancelled"
            ? `Booking ${booking.bookingReference} cancelled.`
            : `Cancellation request submitted for ${booking.bookingReference}.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while processing cancellation. Please try again.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {createdReference ? (
        <Alert variant="success" title="Booking Request Created">
          Your booking reference is{" "}
          <strong className="font-mono">{createdReference}</strong>. A temporary
          reservation hold is active while the turf owner reviews your request.
        </Alert>
      ) : null}

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", `All (${bookings.length})`],
            ["pending", "Pending & Payment"],
            ["confirmed", "Confirmed"],
            ["completed", "Completed"],
            ["closed", "Cancelled / Expired"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-semibold cursor-pointer",
              filter === key
                ? "border-lime/50 bg-violet text-white"
                : "border-control bg-paper text-muted hover:bg-paper",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-control bg-paper p-10 text-center space-y-3">
          <CalendarDays
            className="mx-auto h-9 w-9 text-control"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-ink">
            No bookings found in this view
          </p>
          <Link
            href="/turfs"
            className="inline-flex rounded-lg bg-violet px-4 py-2 text-xs font-semibold text-white hover:bg-violet-hover"
          >
            Find a Turf
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((booking) => {
            const priceText = formatBdtFromPaisa(
              parseNumericStringToPaisa(booking.priceSnapshotBdt.toFixed(2)),
            );
            const canCancel =
              booking.status === "pending_owner_approval" ||
              booking.status === "accepted_awaiting_payment" ||
              booking.status === "payment_verification_pending" ||
              booking.status === "confirmed";
            const isExpanded = expandedId === booking.id;

            return (
              <article
                key={booking.id}
                className="rounded-xl border border-line bg-surface p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-ink">
                        {booking.bookingReference}
                      </span>
                      <Badge variant={bookingBadgeVariant(booking.status)}>
                        {BOOKING_STATUS_LABELS[booking.status]}
                      </Badge>
                      <Badge variant="neutral">
                        Payment: {PAYMENT_STATUS_LABELS[booking.paymentStatus]}
                      </Badge>
                    </div>
                    <Link
                      href={`/turfs/${booking.turfSlug}`}
                      className="block text-base font-semibold text-ink hover:text-lime"
                    >
                      {booking.turfName}{" "}
                      <span className="text-xs font-normal text-muted">
                        · {booking.turfArea}, {booking.turfCity}
                      </span>
                    </Link>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-control" aria-hidden="true" />
                        {formatDhakaDateTime(booking.slotStart)} →{" "}
                        {formatDhakaDateTime(booking.slotEnd, {
                          year: undefined,
                          month: undefined,
                          day: undefined,
                        })}
                      </span>
                      <span className="font-bold text-lime">
                        {priceText}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canCancel ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyId === booking.id}
                        onClick={() => void handleCancel(booking)}
                      >
                        <Ban className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
                        {booking.status === "pending_owner_approval" ||
                        booking.status === "accepted_awaiting_payment"
                          ? "Cancel Request"
                          : "Request Cancellation"}
                      </Button>
                    ) : null}
                    <Link
                      href={`/turfs/${booking.turfSlug}`}
                      className="inline-flex items-center rounded-lg border border-control bg-paper px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-paper"
                    >
                      Rebook
                    </Link>
                    <Link
                      href={`/account/support?bookingId=${booking.id}`}
                      className="inline-flex items-center rounded-lg border border-control bg-paper px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-paper"
                    >
                      Support / Refund
                    </Link>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : booking.id)
                      }
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      History ({booking.statusHistory.length})
                    </Button>
                  </div>
                </div>

                {booking.status === "completed" ? (
                  <div className="border-t border-line/70 pt-2">
                    {reviewedSet.has(booking.id) ? (
                      <Badge variant="success">Verified review published</Badge>
                    ) : (
                      <WriteReviewForm
                        bookingId={booking.id}
                        turfName={booking.turfName}
                      />
                    )}
                  </div>
                ) : null}

                {booking.status === "pending_owner_approval" &&
                booking.ownerResponseDeadlineAt ? (
                  <p className="rounded-lg bg-amber-400/12 px-3 py-2 text-xs text-amber-100">
                    Owner response deadline:{" "}
                    <strong>
                      {formatDhakaDateTime(booking.ownerResponseDeadlineAt)}
                    </strong>{" "}
                    (auto-expires if unanswered)
                  </p>
                ) : null}

                {booking.status === "accepted_awaiting_payment" ? (
                  <div className="rounded-lg border border-lime/35 bg-lime/10 p-3.5 text-xs text-ink space-y-1.5">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <Wallet className="h-4 w-4 text-lime" aria-hidden="true" />
                      Owner accepted your booking — Direct payment required
                    </p>
                    {booking.paymentDeadlineAt ? (
                      <p>
                        Payment deadline:{" "}
                        <strong>
                          {formatDhakaDateTime(booking.paymentDeadlineAt)}
                        </strong>
                      </p>
                    ) : null}
                    <p className="flex flex-wrap gap-x-4 gap-y-1">
                      {booking.ownerBkash ? (
                        <span>
                          bKash: <strong>{booking.ownerBkash}</strong>
                        </span>
                      ) : null}
                      {booking.ownerNagad ? (
                        <span>
                          Nagad: <strong>{booking.ownerNagad}</strong>
                        </span>
                      ) : null}
                      {booking.ownerBankDetails ? (
                        <span>
                          Bank Transfer:{" "}
                          <strong>{booking.ownerBankDetails}</strong>
                        </span>
                      ) : null}
                      {booking.ownerPhone ? (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" aria-hidden="true" />
                          {booking.ownerPhone}
                        </span>
                      ) : null}
                    </p>
                    <SubmitPaymentForm
                      bookingId={booking.id}
                      bookingReference={booking.bookingReference}
                      priceSnapshotBdt={booking.priceSnapshotBdt}
                      cashAtVenueEnabled={cashAtVenueEnabled}
                    />
                  </div>
                ) : null}

                {booking.status === "payment_verification_pending" ? (
                  <div className="rounded-lg border border-accent/35 bg-violet-tint/70 p-3.5 text-xs text-ink space-y-2">
                    <p className="font-semibold text-accent">
                      Payment submitted — awaiting turf owner verification
                    </p>
                    <p className="text-muted">
                      Need to submit updated proof or additional evidence? You
                      can attach another record below without overwriting prior
                      history.
                    </p>
                    <SubmitPaymentForm
                      bookingId={booking.id}
                      bookingReference={booking.bookingReference}
                      priceSnapshotBdt={booking.priceSnapshotBdt}
                      cashAtVenueEnabled={cashAtVenueEnabled}
                    />
                  </div>
                ) : null}

                {booking.rejectionReason ? (
                  <p className="text-xs font-medium text-rose-300">
                    Rejection reason: {booking.rejectionReason}
                  </p>
                ) : null}

                {isExpanded ? (
                  <div className="border-t border-line/70 pt-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                      Status History
                    </h3>
                    <ul className="mt-2 space-y-1.5">
                      {booking.statusHistory.map((h) => (
                        <li
                          key={h.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-paper px-3 py-2 text-xs"
                        >
                          <span>
                            <strong>{BOOKING_STATUS_LABELS[h.toStatus]}</strong>
                            {h.reason ? ` — ${h.reason}` : ""}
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
          })}
        </div>
      )}
    </div>
  );
}
