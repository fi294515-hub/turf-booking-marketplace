"use client";

import { Flag } from "lucide-react";
import { useState } from "react";

interface ReportReviewButtonProps {
  reviewId: string;
}

export function ReportReviewButton({ reviewId }: ReportReviewButtonProps) {
  const [status, setStatus] = useState<"idle" | "busy" | "reported" | "error">(
    "idle",
  );
  const [message, setMessage] = useState<string | null>(null);

  async function handleReport() {
    const reason = window.prompt(
      "Why are you reporting this review? (minimum 5 characters)",
    );
    if (!reason || reason.trim().length < 5) return;

    setStatus("busy");
    setMessage(null);

    try {
      const response = await fetch("/api/reviews/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewId, reason: reason.trim() }),
      });

      const payload = (await response.json()) as {
        error?: { message?: string };
      };

      if (!response.ok) {
        setStatus("error");
        setMessage(payload.error?.message ?? "Unable to report review.");
        return;
      }

      setStatus("reported");
      setMessage("Reported for admin moderation");
    } catch {
      setStatus("error");
      setMessage("Network error");
    }
  }

  if (status === "reported") {
    return (
      <span className="text-[11px] font-medium text-amber-700">
        {message}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={status === "busy"}
        onClick={() => void handleReport()}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-red-700 cursor-pointer"
      >
        <Flag className="h-3 w-3" aria-hidden="true" />
        Report
      </button>
      {status === "error" && message && (
        <span className="text-[11px] text-red-600">{message}</span>
      )}
    </span>
  );
}
