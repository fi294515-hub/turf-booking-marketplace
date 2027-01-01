"use client";

import { Loader2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { compressImageForUpload } from "@/lib/utils/image-compress";
import { PAYMENT_METHOD_LABELS } from "@/lib/validators/payment";
import type { PaymentMethod } from "@/types/domain";

interface SubmitPaymentFormProps {
  bookingId: string;
  bookingReference: string;
  priceSnapshotBdt: number;
  cashAtVenueEnabled: boolean;
}

export function SubmitPaymentForm({
  bookingId,
  bookingReference,
  priceSnapshotBdt,
  cashAtVenueEnabled,
}: SubmitPaymentFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bkash");
  const [amountBdt, setAmountBdt] = useState(priceSnapshotBdt.toFixed(2));
  const [transactionReference, setTransactionReference] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const availableMethods: PaymentMethod[] = cashAtVenueEnabled
    ? ["bkash", "nagad", "bank_transfer", "cash_at_venue", "other"]
    : ["bkash", "nagad", "bank_transfer", "other"];

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    try {
      const fd = new FormData();
      fd.set("bookingId", bookingId);
      fd.set("paymentMethod", paymentMethod);
      fd.set("amountBdt", amountBdt);
      if (transactionReference.trim()) {
        fd.set("transactionReference", transactionReference.trim());
      }
      if (evidenceFile) {
        const compressed = await compressImageForUpload(evidenceFile);
        fd.set("evidence", compressed);
      }

      const res = await fetch("/api/payments/submit", {
        method: "POST",
        body: fd,
      });
      const payload = await res.json();

      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to submit payment record.",
        });
        return;
      }

      setFeedback({
        type: "success",
        text: `Payment record submitted for ${bookingReference}. Waiting for turf owner verification.`,
      });
      setTransactionReference("");
      setEvidenceFile(null);
      setOpen(false);
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "Network error submitting payment." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3 pt-1">
      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      {!open ? (
        <Button size="sm" onClick={() => setOpen(true)}>
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          Submit Payment Details &amp; Evidence
        </Button>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="space-y-3.5 rounded-lg border border-lime/35 bg-surface p-4"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wide text-lime">
              Direct Payment Submission — {bookingReference}
            </h4>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-muted hover:text-ink cursor-pointer"
            >
              Close
            </button>
          </div>

          <p className="text-xs text-muted">
            Pay the turf owner directly, then enter your transaction details
            below. Uploaded screenshots are supporting evidence only — never
            proof that money was received. The turf owner must verify actual
            receipt in their account statement before confirmation.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor={`pay-method-${bookingId}`}
                className="block text-sm font-medium text-ink"
              >
                Payment method
              </label>
              <select
                id={`pay-method-${bookingId}`}
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as PaymentMethod)
                }
                className="block h-11 w-full rounded-lg border border-control bg-paper px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                {availableMethods.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            <Input
              name="amountBdt"
              type="number"
              step="0.01"
              min={priceSnapshotBdt}
              label="Amount paid (BDT ৳)"
              required
              value={amountBdt}
              onChange={(e) => setAmountBdt(e.target.value)}
            />
          </div>

          {paymentMethod !== "cash_at_venue" ? (
            <>
              <Input
                name="transactionReference"
                label="Transaction reference / TrxID"
                placeholder="e.g. 9HG4K2L8P1"
                required
                value={transactionReference}
                onChange={(e) => setTransactionReference(e.target.value)}
              />

              <div className="space-y-1.5">
                <label
                  htmlFor={`pay-file-${bookingId}`}
                  className="block text-sm font-medium text-ink"
                >
                  Payment screenshot (optional · JPEG/PNG/WebP · max 5 MB)
                </label>
                <input
                  id={`pay-file-${bookingId}`}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-violet file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-violet-hover"
                />
              </div>
            </>
          ) : (
            <Alert variant="info">
              Cash-at-venue bookings remain marked <strong>Cash Pending</strong>{" "}
              until the turf owner confirms cash collection at the venue.
            </Alert>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              Submit Payment Record
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
