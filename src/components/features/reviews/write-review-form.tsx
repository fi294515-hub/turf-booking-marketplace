"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface WriteReviewFormProps {
  bookingId: string;
  turfName: string;
}

export function WriteReviewForm({ bookingId, turfName }: WriteReviewFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId,
          rating,
          comment: comment.trim() || null,
        }),
      });
      const payload = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setError(payload.error?.message ?? "Failed to submit review.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error while submitting review.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) {
    return (
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={() => setOpen(true)}
      >
        <Star className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
        Write Verified Review
      </Button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-3 rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-900">
          Rate your session at {turfName}
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
        >
          Cancel
        </button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <div className="flex items-center gap-1.5" role="group" aria-label="Star rating">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            aria-label={`${value} star${value > 1 ? "s" : ""}`}
            aria-pressed={rating === value}
            onClick={() => setRating(value)}
            className="rounded p-1 hover:bg-amber-100 cursor-pointer"
          >
            <Star
              className={
                value <= rating
                  ? "h-5 w-5 fill-amber-400 text-amber-500"
                  : "h-5 w-5 text-slate-300"
              }
              aria-hidden="true"
            />
          </button>
        ))}
        <span className="ml-2 text-xs font-semibold text-slate-700">
          {rating} / 5
        </span>
      </div>

      <textarea
        rows={3}
        maxLength={1200}
        placeholder="Share turf surface quality, lighting, staff helpfulness, and venue cleanliness..."
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
      />

      <Button type="submit" size="sm" disabled={submitting}>
        {submitting ? "Publishing..." : "Publish Verified Review"}
      </Button>
    </form>
  );
}
