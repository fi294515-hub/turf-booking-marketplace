"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import type { DisasterRecoveryStatus } from "@/services/disaster-recovery.service";

interface DrReadinessPanelProps {
  status: DisasterRecoveryStatus;
}

export function DrReadinessPanel({ status }: DrReadinessPanelProps) {
  const router = useRouter();
  const [archiving, setArchiving] = useState(false);
  const [loggingDrill, setLoggingDrill] = useState(false);
  const [measuredRpo, setMeasuredRpo] = useState("");
  const [measuredRto, setMeasuredRto] = useState("");
  const [restoredTarget, setRestoredTarget] = useState("staging-restore-branch");
  const [reconVerified, setReconVerified] = useState(true);
  const [storageVerified, setStorageVerified] = useState(true);
  const [drillNotes, setDrillNotes] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleRunArchive() {
    setArchiving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/security/dr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_financial_archive" }),
      });
      const payload = (await res.json()) as {
        data?: { sha256Checksum?: string; storagePath?: string };
        error?: { message?: string };
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to archive financial export.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Financial snapshot archived to private storage (SHA-256: ${payload.data?.sha256Checksum?.slice(0, 16) ?? ""}…).`,
      });
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error archiving snapshot." });
    } finally {
      setArchiving(false);
    }
  }

  async function handleLogDrill(e: FormEvent) {
    e.preventDefault();
    setLoggingDrill(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/security/dr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_restore_drill",
          measuredRpoMinutes: Number(measuredRpo),
          measuredRtoMinutes: Number(measuredRto),
          restoredToTarget: restoredTarget,
          financialReconciliationVerified: reconVerified,
          storageRecoveryVerified: storageVerified,
          notes: drillNotes,
        }),
      });
      const payload = (await res.json()) as {
        data?: { passed?: boolean };
        error?: { message?: string };
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload.error?.message ?? "Failed to log restoration drill.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: payload.data?.passed
          ? "Quarterly restoration drill recorded as PASSED within RPO/RTO targets."
          : "Restoration drill recorded (did not meet RPO/RTO or verification targets).",
      });
      setMeasuredRpo("");
      setMeasuredRto("");
      setDrillNotes("");
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error logging drill." });
    } finally {
      setLoggingDrill(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Backup, Financial Archival &amp; Disaster Recovery Readiness
          </h2>
          <p className="text-xs text-muted">
            Targets: RPO &le; {status.targetRpoMinutes} minutes &middot; RTO
            &le; {status.targetRtoMinutes / 60} hours. Targets are only marked
            proven after a passing quarterly restoration drill.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge
            variant={status.targetsProvenByRecentDrill ? "success" : "warning"}
          >
            {status.targetsProvenByRecentDrill
              ? "RPO/RTO Proven (Quarterly Drill Passed)"
              : "RPO/RTO Targets Unverified — Drill Required"}
          </Badge>
          <Badge
            variant={
              status.archiveStatus === "healthy"
                ? "success"
                : status.archiveStatus === "stale"
                  ? "warning"
                  : "danger"
            }
          >
            Financial Archive: {status.archiveStatus.replaceAll("_", " ")}
          </Badge>
        </div>
      </div>

      {feedback && <Alert variant={feedback.type}>{feedback.text}</Alert>}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-line bg-paper p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Private Financial Export Archive (Daily 02:00 Dhaka)
            </h3>
            <Button
              type="button"
              size="sm"
              disabled={archiving}
              onClick={handleRunArchive}
            >
              {archiving ? "Archiving..." : "Run Snapshot Now"}
            </Button>
          </div>
          {status.lastFinancialArchive ? (
            <div className="space-y-1 text-xs text-muted">
              <p>
                Last snapshot:{" "}
                <strong className="text-ink">
                  {formatDhakaDateTime(status.lastFinancialArchive.createdAt)}
                </strong>
              </p>
              <p className="font-mono text-[11px] break-all">
                SHA-256: {status.lastFinancialArchive.sha256Checksum ?? "—"}
              </p>
              <p>
                Reconciliation:{" "}
                {status.lastFinancialArchive.financialReconciliationVerified
                  ? "Verified (0 discrepancy)"
                  : "Discrepancy detected"}
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted">
              No financial export snapshot recorded yet. Run one now or wait for
              the 02:00 Asia/Dhaka schedule.
            </p>
          )}
        </div>

        <form
          onSubmit={handleLogDrill}
          className="rounded-lg border border-line bg-paper p-4 space-y-3"
        >
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Record Quarterly Restoration Drill Result
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <Input
              id="dr-rpo-mins"
              label="Measured RPO (min)"
              type="number"
              min="0"
              required
              placeholder="e.g. 5"
              value={measuredRpo}
              onChange={(e) => setMeasuredRpo(e.target.value)}
            />
            <Input
              id="dr-rto-mins"
              label="Measured RTO (min)"
              type="number"
              min="0"
              required
              placeholder="e.g. 45"
              value={measuredRto}
              onChange={(e) => setMeasuredRto(e.target.value)}
            />
            <Input
              id="dr-target-env"
              label="Restored Target"
              type="text"
              required
              value={restoredTarget}
              onChange={(e) => setRestoredTarget(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-muted">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={reconVerified}
                onChange={(e) => setReconVerified(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-control"
              />
              Ledger reconciliation verified
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={storageVerified}
                onChange={(e) => setStorageVerified(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-control"
              />
              Storage buckets (evidence &amp; images) verified
            </label>
          </div>
          <Input
            id="dr-drill-notes"
            label="Drill Evidence & Observations"
            type="text"
            required
            minLength={10}
            placeholder="e.g. Restored PITR snapshot into staging branch, verified 0 ledger discrepancy and storage downloads"
            value={drillNotes}
            onChange={(e) => setDrillNotes(e.target.value)}
          />
          <Button type="submit" size="sm" variant="secondary" disabled={loggingDrill}>
            {loggingDrill ? "Recording..." : "Log Immutable Drill Record"}
          </Button>
        </form>
      </div>
    </section>
  );
}
