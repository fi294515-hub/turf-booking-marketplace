"use client";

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

interface OwnerDisputesClientProps {
  disputes: DisputeItem[];
  refunds: RefundRequestItem[];
}

export function OwnerDisputesClient({
  disputes,
  refunds,
}: OwnerDisputesClientProps) {
  const router = useRouter();
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleRespond(disputeId: string) {
    const ownerResponse = (responses[disputeId] ?? "").trim();
    if (ownerResponse.length < 10) {
      setFeedback({
        type: "error",
        text: "Provide a detailed response of at least 10 characters.",
      });
      return;
    }

    setBusyId(disputeId);
    setFeedback(null);
    try {
      const res = await fetch("/api/owner/disputes/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disputeId, ownerResponse }),
      });
      const payload = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to submit dispute response.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: "Your response has been recorded for administrator review.",
      });
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error." });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {feedback && <Alert variant={feedback.type}>{feedback.text}</Alert>}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Booking Disputes ({disputes.length})
        </h2>
        {disputes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No customer disputes on your turfs.
          </div>
        ) : (
          <div className="space-y-3">
            {disputes.map((d) => (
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
                    {formatDhakaDateTime(d.createdAt)}
                  </span>
                </div>

                <p className="text-xs text-slate-700">
                  <strong>Customer ({d.customerName}):</strong> {d.description}
                </p>

                {d.ownerResponse && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <strong>Your Response:</strong> {d.ownerResponse}
                  </div>
                )}

                {d.resolution && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-emerald-950">
                    <strong>Administrator Resolution:</strong> {d.resolution}
                  </div>
                )}

                {(d.status === "open" || d.status === "under_review") && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <textarea
                      rows={2}
                      aria-label={`Response for dispute ${d.id}`}
                      placeholder="Submit your factual response and any payout/scheduling context for administrators..."
                      value={responses[d.id] ?? d.ownerResponse ?? ""}
                      onChange={(e) =>
                        setResponses((prev) => ({
                          ...prev,
                          [d.id]: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === d.id}
                      onClick={() => void handleRespond(d.id)}
                    >
                      {busyId === d.id
                        ? "Saving..."
                        : d.ownerResponse
                          ? "Update Response"
                          : "Submit Owner Response"}
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Customer Refund Requests ({refunds.length})
        </h2>
        {refunds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No customer refund requests on your turfs.
          </div>
        ) : (
          <div className="space-y-2.5">
            {refunds.map((r) => (
              <article
                key={r.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {r.bookingReference}
                    </span>
                    <span className="text-xs font-semibold text-slate-900">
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
                    {formatDhakaDateTime(r.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-700">
                  <strong>{r.customerName}:</strong> {r.reason}
                </p>
                {r.resolutionNotes && (
                  <p className="text-xs text-slate-600">
                    <strong>Admin Note:</strong> {r.resolutionNotes}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
