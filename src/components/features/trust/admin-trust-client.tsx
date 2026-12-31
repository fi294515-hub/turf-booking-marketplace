"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type {
  DisputeItem,
  RefundRequestItem,
} from "@/services/disputes-refunds.service";
import type { ManagedReviewItem } from "@/services/reviews.service";

interface AdminTrustClientProps {
  disputes: DisputeItem[];
  refunds: RefundRequestItem[];
  reviews: ManagedReviewItem[];
}

export function AdminTrustClient({
  disputes,
  refunds,
  reviews,
}: AdminTrustClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"disputes" | "refunds" | "reviews">(
    "disputes",
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [refundNotes, setRefundNotes] = useState<Record<string, string>>({});
  const [disputeResolutions, setDisputeResolutions] = useState<
    Record<string, string>
  >({});
  const [disputeInternalNotes, setDisputeInternalNotes] = useState<
    Record<string, string>
  >({});

  async function decideRefund(
    refundRequestId: string,
    decision: "approved" | "rejected" | "processed",
  ) {
    const notes = (refundNotes[refundRequestId] ?? "").trim();
    if (notes.length < 5) {
      setFeedback({
        type: "error",
        text: "Enter resolution notes (at least 5 characters) before updating a refund request.",
      });
      return;
    }

    setBusyId(refundRequestId);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/refunds/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          refundRequestId,
          decision,
          resolutionNotes: notes,
        }),
      });
      const payload = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to update refund request.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Refund request marked ${decision}.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while updating refund request.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function resolveDispute(
    disputeId: string,
    status: "under_review" | "resolved" | "closed",
  ) {
    const resolution = (disputeResolutions[disputeId] ?? "").trim();
    const internalNotes = (disputeInternalNotes[disputeId] ?? "").trim();

    if (status !== "under_review" && resolution.length < 10) {
      setFeedback({
        type: "error",
        text: "Provide a resolution summary of at least 10 characters.",
      });
      return;
    }

    setBusyId(disputeId);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/disputes/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disputeId,
          status,
          resolution: resolution || undefined,
          internalNotes: internalNotes || undefined,
        }),
      });
      const payload = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to update dispute.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Dispute updated to ${status.replaceAll("_", " ")}.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while updating dispute.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function moderateReview(
    reviewId: string,
    moderationStatus: "published" | "hidden" | "removed",
  ) {
    const reason = window.prompt(
      `Enter audit reason to mark this review "${moderationStatus}" (min 5 chars):`,
    );
    if (!reason || reason.trim().length < 5) return;

    setBusyId(reviewId);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/reviews/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewId,
          moderationStatus,
          reason: reason.trim(),
        }),
      });
      const payload = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to moderate review.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Review marked ${moderationStatus} and turf rating recalculated.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while moderating review.",
      });
    } finally {
      setBusyId(null);
    }
  }

  const openDisputesCount = disputes.filter(
    (d) => d.status === "open" || d.status === "under_review",
  ).length;
  const pendingRefundsCount = refunds.filter(
    (r) => r.status === "pending" || r.status === "approved",
  ).length;
  const flaggedReviewsCount = reviews.filter(
    (r) => r.moderationStatus === "flagged" || r.reportCount > 0,
  ).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Active Disputes
          </p>
          <p className="mt-1.5 text-2xl font-bold text-amber-800">
            {openDisputesCount}
          </p>
          <p className="text-xs text-slate-500">{disputes.length} total cases</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Open Refund Requests
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {pendingRefundsCount}
          </p>
          <p className="text-xs text-slate-500">{refunds.length} total requests</p>
        </div>
        <div className="rounded-xl border border-red-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Flagged / Reported Reviews
          </p>
          <p className="mt-1.5 text-2xl font-bold text-red-700">
            {flaggedReviewsCount}
          </p>
          <p className="text-xs text-slate-500">{reviews.length} total reviews</p>
        </div>
      </div>

      {feedback && <Alert variant={feedback.type}>{feedback.text}</Alert>}

      <div
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-2"
        role="tablist"
        aria-label="Trust and Moderation Sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "disputes"}
          onClick={() => setActiveTab("disputes")}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
            activeTab === "disputes"
              ? "bg-emerald-700 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          Disputes ({disputes.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "refunds"}
          onClick={() => setActiveTab("refunds")}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
            activeTab === "refunds"
              ? "bg-emerald-700 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          Refund Requests ({refunds.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "reviews"}
          onClick={() => setActiveTab("reviews")}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
            activeTab === "reviews"
              ? "bg-emerald-700 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          Review Moderation ({reviews.length})
        </button>
      </div>

      {/* Disputes Tab */}
      {activeTab === "disputes" && (
        <div className="space-y-4">
          {disputes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
              No disputes recorded.
            </div>
          ) : (
            disputes.map((d) => (
              <article
                key={d.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {d.bookingReference}
                    </span>
                    <span className="text-sm font-semibold text-slate-900">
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
                  <span className="text-xs text-slate-500">
                    {d.turfName} · {formatDhakaDateTime(d.createdAt)}
                  </span>
                </div>

                <p className="text-xs text-slate-700">
                  <strong>Customer ({d.customerName}):</strong> {d.description}
                </p>

                {d.ownerResponse ? (
                  <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                    <strong>Owner Response:</strong> {d.ownerResponse}
                  </p>
                ) : (
                  <p className="text-xs italic text-slate-500">
                    Awaiting owner response.
                  </p>
                )}

                {d.internalNotes && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50/40 p-2.5 text-xs text-amber-950">
                    <strong>Internal Notes (Admin-only):</strong>{" "}
                    {d.internalNotes}
                  </p>
                )}

                {d.status !== "closed" && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        placeholder="Resolution message visible to customer & owner..."
                        value={disputeResolutions[d.id] ?? d.resolution ?? ""}
                        onChange={(e) =>
                          setDisputeResolutions((prev) => ({
                            ...prev,
                            [d.id]: e.target.value,
                          }))
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Internal admin-only notes (optional)..."
                        value={
                          disputeInternalNotes[d.id] ?? d.internalNotes ?? ""
                        }
                        onChange={(e) =>
                          setDisputeInternalNotes((prev) => ({
                            ...prev,
                            [d.id]: e.target.value,
                          }))
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busyId === d.id}
                        onClick={() => void resolveDispute(d.id, "under_review")}
                      >
                        Mark Under Review
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyId === d.id}
                        onClick={() => void resolveDispute(d.id, "resolved")}
                      >
                        Resolve Dispute
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={busyId === d.id}
                        onClick={() => void resolveDispute(d.id, "closed")}
                      >
                        Close Case
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* Refunds Tab */}
      {activeTab === "refunds" && (
        <div className="space-y-4">
          {refunds.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
              No refund requests recorded.
            </div>
          ) : (
            refunds.map((r) => (
              <article
                key={r.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {r.bookingReference}
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {formatBdtFromPaisa(
                        parseNumericStringToPaisa(r.amountBdt.toFixed(2)),
                      )}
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
                  <span className="text-xs text-slate-500">
                    {r.turfName} · {formatDhakaDateTime(r.createdAt)}
                  </span>
                </div>

                <p className="text-xs text-slate-700">
                  <strong>{r.customerName}:</strong> {r.reason}
                </p>

                {r.resolutionNotes && (
                  <p className="rounded bg-slate-50 p-2 text-xs text-slate-700">
                    <strong>Resolution Note:</strong> {r.resolutionNotes}
                  </p>
                )}

                {(r.status === "pending" || r.status === "approved") && (
                  <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      placeholder="Policy decision / refund transfer reference (min 5 chars)..."
                      value={refundNotes[r.id] ?? ""}
                      onChange={(e) =>
                        setRefundNotes((prev) => ({
                          ...prev,
                          [r.id]: e.target.value,
                        }))
                      }
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                    {r.status === "pending" && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={busyId === r.id}
                          onClick={() => void decideRefund(r.id, "approved")}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          disabled={busyId === r.id}
                          onClick={() => void decideRefund(r.id, "rejected")}
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === r.id}
                      onClick={() => void decideRefund(r.id, "processed")}
                    >
                      Mark Refund Processed
                    </Button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* Reviews Moderation Tab */}
      {activeTab === "reviews" && (
        <div className="space-y-4">
          {reviews.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
              No reviews submitted yet.
            </div>
          ) : (
            reviews.map((review) => (
              <article
                key={review.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {review.turfName}
                    </span>
                    <span className="font-mono text-xs text-slate-500">
                      {review.bookingReference}
                    </span>
                    <Badge
                      variant={
                        review.moderationStatus === "published"
                          ? "success"
                          : review.moderationStatus === "flagged"
                            ? "warning"
                            : "danger"
                      }
                    >
                      {review.moderationStatus}
                    </Badge>
                    {review.reportCount > 0 && (
                      <Badge variant="danger">
                        {review.reportCount} report(s)
                      </Badge>
                    )}
                  </div>
                  <span className="text-xs text-slate-500">
                    By {review.customerName} ·{" "}
                    {formatDhakaDateTime(review.createdAt)}
                  </span>
                </div>

                <div className="flex items-center gap-0.5">
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <Star
                      key={idx}
                      className={
                        idx < review.rating
                          ? "h-3.5 w-3.5 fill-amber-400 text-amber-500"
                          : "h-3.5 w-3.5 text-slate-200"
                      }
                      aria-hidden="true"
                    />
                  ))}
                </div>

                {review.comment && (
                  <p className="text-xs text-slate-700">{review.comment}</p>
                )}

                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-2.5">
                  {review.moderationStatus !== "published" && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === review.id}
                      onClick={() => void moderateReview(review.id, "published")}
                    >
                      Publish / Restore
                    </Button>
                  )}
                  {review.moderationStatus !== "hidden" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busyId === review.id}
                      onClick={() => void moderateReview(review.id, "hidden")}
                    >
                      Hide Review
                    </Button>
                  )}
                  {review.moderationStatus !== "removed" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      disabled={busyId === review.id}
                      onClick={() => void moderateReview(review.id, "removed")}
                    >
                      Remove Review
                    </Button>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
}
