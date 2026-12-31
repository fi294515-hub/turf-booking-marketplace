"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { ManagedReviewItem } from "@/services/reviews.service";

interface OwnerReviewsClientProps {
  reviews: ManagedReviewItem[];
}

export function OwnerReviewsClient({ reviews }: OwnerReviewsClientProps) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function submitResponse(reviewId: string) {
    const responseText = (drafts[reviewId] ?? "").trim();
    if (responseText.length < 3) {
      setFeedback({
        type: "error",
        text: "Enter a response of at least 3 characters.",
      });
      return;
    }

    setBusyId(reviewId);
    setFeedback(null);

    try {
      const res = await fetch("/api/reviews/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewId, response: responseText }),
      });
      const payload = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to post response.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: "Your response has been published and the customer was notified.",
      });
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error." });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {feedback && <Alert variant={feedback.type}>{feedback.text}</Alert>}

      {reviews.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          No customer reviews yet. Verified customers can leave ratings after
          their booked sessions are completed.
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((review) => (
            <article
              key={review.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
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
                  </div>
                  <div className="mt-1 flex items-center gap-1">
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
                    <span className="ml-1 text-xs text-slate-500">
                      {formatDhakaDateTime(review.createdAt)}
                    </span>
                  </div>
                </div>
              </div>

              {review.comment && (
                <p className="text-sm leading-6 text-slate-700">
                  {review.comment}
                </p>
              )}

              {review.ownerResponse ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-slate-800">
                  <p className="font-semibold text-emerald-900">
                    Your Published Response
                  </p>
                  <p className="mt-1">{review.ownerResponse}</p>
                </div>
              ) : (
                <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row">
                  <input
                    type="text"
                    aria-label={`Owner response for review ${review.id}`}
                    placeholder="Write a polite public response to this customer..."
                    value={drafts[review.id] ?? ""}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [review.id]: e.target.value,
                      }))
                    }
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === review.id}
                    onClick={() => void submitResponse(review.id)}
                  >
                    {busyId === review.id ? "Posting..." : "Post Response"}
                  </Button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
