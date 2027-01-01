"use client";

import { CheckCircle2, FileSignature, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatDhakaDateTime } from "@/lib/utils/datetime";

interface OwnerAgreementCardProps {
  agreementSignedAt: string | null;
  agreementVersion: string | null;
}

const CURRENT_AGREEMENT_VERSION = "2026-v1";

export function OwnerAgreementCard({
  agreementSignedAt,
  agreementVersion,
}: OwnerAgreementCardProps) {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  if (agreementSignedAt) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-lime/35 bg-surface px-5 py-3.5 text-xs">
        <div className="flex items-center gap-2.5">
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-lime"
            aria-hidden="true"
          />
          <span className="text-ink">
            <strong>Owner-Platform &amp; Commission Agreement</strong> (
            {agreementVersion ?? CURRENT_AGREEMENT_VERSION}) digitally signed on{" "}
            <span className="text-muted">
              {formatDhakaDateTime(agreementSignedAt)}
            </span>
            .
          </span>
        </div>
      </div>
    );
  }

  async function handleSign() {
    if (!checked) {
      setFeedback({
        type: "error",
        text: "Please check the confirmation box before signing the agreement.",
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/owner/agreement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agreementVersion: CURRENT_AGREEMENT_VERSION,
          acceptedCommissionTerms: true,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to record agreement sign-off.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Owner-Platform Agreement (${CURRENT_AGREEMENT_VERSION}) signed and logged for KYC review.`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while signing agreement.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-amber-400/40 bg-amber-950/20 p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-400/15 text-amber-300">
          <FileSignature className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-ink">
            Action Required: Sign Owner-Platform &amp; Commission Agreement (
            {CURRENT_AGREEMENT_VERSION})
          </h2>
          <p className="text-xs leading-5 text-muted">
            Required as part of TurfBD&apos;s 6-point Owner KYC/KYB verification
            before turf listings can be published publicly. By signing, you
            agree to honor platform bookings at their locked price snapshot,
            verify direct customer payments honestly, settle accrued marketplace
            commissions on schedule, and refrain from soliciting platform
            customers off-platform.
          </p>
        </div>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="h-4 w-4 rounded border-control"
          />
          <span>
            I have read and agree to the TurfBD Owner-Platform &amp; Commission
            Agreement ({CURRENT_AGREEMENT_VERSION}).
          </span>
        </label>

        <Button
          type="button"
          size="sm"
          disabled={busy || !checked}
          onClick={() => void handleSign()}
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <FileSignature className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Digitally Sign Agreement
        </Button>
      </div>
    </section>
  );
}
