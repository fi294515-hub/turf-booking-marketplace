"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { OwnerIntegrityReport } from "@/services/integrity.service";

const SIGNAL_LABELS: Record<string, string> = {
  reject_then_block: "Rejected Booking → Blocked Same Slot",
  cancel_then_block: "Cancelled Booking → Blocked Same Slot",
  high_rejection_rate: "Elevated Rejection Rate",
  repeat_pair_cancellations: "Repeated Customer-Owner Cancellations",
  off_platform_solicitation_report: "Customer Reported Off-Platform Bypass",
};

interface OwnerIntegrityPanelProps {
  report: OwnerIntegrityReport;
}

export function OwnerIntegrityPanel({ report }: OwnerIntegrityPanelProps) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleReviewSignal(
    signalId: string,
    status: "reviewing" | "dismissed" | "actioned",
  ) {
    const notes = window.prompt(
      `Enter review note for marking signal "${status}" (min 5 chars):`,
    );
    if (!notes || notes.trim().length < 5) return;

    setBusyId(signalId);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/integrity", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signalId, status, notes: notes.trim() }),
      });
      const payload = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to update signal.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Integrity signal updated to ${status} and logged.`,
      });
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error updating signal." });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Owner Performance &amp; Anti-Collusion Monitoring (Last{" "}
            {report.lookbackDays} Days)
          </h2>
          <p className="text-xs text-muted">
            Tracks rejection rates, post-rejection/post-cancellation slot
            blocking, repeat cancelled customer pairs, and off-platform bypass
            reports from live booking records.
          </p>
        </div>
        <Badge
          variant={
            report.owners.some((o) => o.riskLevel === "high")
              ? "danger"
              : report.owners.some((o) => o.riskLevel === "watch")
                ? "warning"
                : "success"
          }
        >
          {report.recentSignals.filter((s) => s.status === "open").length} Open
          Signal(s)
        </Badge>
      </div>

      {feedback && <Alert variant={feedback.type}>{feedback.text}</Alert>}

      <div className="overflow-x-auto rounded-lg border border-line">
        {report.owners.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted">
            No owners onboarded yet.
          </div>
        ) : (
          <table className="min-w-full divide-y divide-line text-left text-xs">
            <thead className="bg-paper font-semibold uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3.5 py-2.5">Owner / Business</th>
                <th className="px-3.5 py-2.5">KYC / Terms</th>
                <th className="px-3.5 py-2.5">Requests</th>
                <th className="px-3.5 py-2.5">Rejection %</th>
                <th className="px-3.5 py-2.5">Cancel %</th>
                <th className="px-3.5 py-2.5">Reject/Cancel→Block</th>
                <th className="px-3.5 py-2.5">Bypass Reports</th>
                <th className="px-3.5 py-2.5">Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {report.owners.map((row) => (
                <tr key={row.ownerId} className="hover:bg-paper/75">
                  <td className="px-3.5 py-2.5">
                    <p className="font-semibold text-ink">{row.businessName}</p>
                    <p className="text-muted">{row.ownerName}</p>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <Badge
                      variant={
                        row.verificationStatus === "verified" &&
                        row.agreementSigned
                          ? "success"
                          : "warning"
                      }
                    >
                      {row.verificationStatus}
                      {row.agreementSigned ? " · Signed" : " · Unsigned"}
                    </Badge>
                  </td>
                  <td className="px-3.5 py-2.5 text-ink">
                    {row.totalRequests}{" "}
                    <span className="text-muted">
                      ({row.confirmedOrCompleted} conf)
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5 text-muted">
                    {row.rejectionRatePct.toFixed(1)}% ({row.rejectedCount})
                  </td>
                  <td className="px-3.5 py-2.5 text-muted">
                    {row.cancellationRatePct.toFixed(1)}% ({row.cancelledCount})
                  </td>
                  <td className="px-3.5 py-2.5 font-semibold text-ink">
                    {row.rejectThenBlockCount + row.cancelThenBlockCount}
                  </td>
                  <td className="px-3.5 py-2.5 font-semibold text-ink">
                    {row.offPlatformReports}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <Badge
                      variant={
                        row.riskLevel === "high"
                          ? "danger"
                          : row.riskLevel === "watch"
                            ? "warning"
                            : "success"
                      }
                    >
                      {row.riskLevel}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {report.recentSignals.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Recent Integrity &amp; Anti-Collusion Signals
          </h3>
          {report.recentSignals.map((sig) => (
            <div
              key={sig.id}
              className="flex flex-col gap-2 rounded-lg border border-line bg-paper p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={sig.severity === "high" ? "danger" : "warning"}>
                    {SIGNAL_LABELS[sig.signalType] ?? sig.signalType}
                  </Badge>
                  <Badge
                    variant={
                      sig.status === "actioned"
                        ? "danger"
                        : sig.status === "dismissed"
                          ? "neutral"
                          : "warning"
                    }
                  >
                    {sig.status}
                  </Badge>
                  <span className="font-semibold text-ink">
                    {sig.businessName}
                    {sig.turfName ? ` · ${sig.turfName}` : ""}
                  </span>
                </div>
                <p className="text-muted">
                  Detected {formatDhakaDateTime(sig.createdAt)}
                  {typeof sig.details?.booking_reference === "string"
                    ? ` · Booking ${sig.details.booking_reference}`
                    : ""}
                </p>
              </div>

              {sig.status === "open" || sig.status === "reviewing" ? (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busyId === sig.id}
                    onClick={() => handleReviewSignal(sig.id, "dismissed")}
                  >
                    Dismiss
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={busyId === sig.id}
                    onClick={() => handleReviewSignal(sig.id, "actioned")}
                  >
                    Mark Actioned
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
