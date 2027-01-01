import { z } from "zod";

import { positiveBdtAmountSchema, uuidSchema } from "@/lib/validators/common";

export const PAYMENT_METHOD_LABELS = {
  bkash: "bKash",
  nagad: "Nagad",
  bank_transfer: "Bank Transfer",
  cash_at_venue: "Cash at Venue",
  other: "Other Approved Method",
} as const;

export const submitPaymentSchema = z
  .object({
    bookingId: uuidSchema,
    paymentMethod: z.enum([
      "bkash",
      "nagad",
      "bank_transfer",
      "cash_at_venue",
      "other",
    ]),
    amountBdt: positiveBdtAmountSchema,
    transactionReference: z.string().trim().max(100).optional().nullable(),
    paidAt: z.string().datetime({ offset: true }).optional().nullable(),
  })
  .refine(
    (d) =>
      d.paymentMethod === "cash_at_venue" ||
      (d.transactionReference !== undefined &&
        d.transactionReference !== null &&
        d.transactionReference.length >= 3),
    {
      message: "Transaction reference (minimum 3 characters) is required for digital/bank payments",
      path: ["transactionReference"],
    },
  );

export const verifyPaymentSchema = z
  .object({
    paymentId: uuidSchema,
    action: z.enum([
      "verify",
      "reject",
      "request_evidence",
      "mark_cash_received",
    ]),
    notes: z.string().trim().max(500).optional(),
  })
  .refine(
    (d) =>
      d.action === "verify" ||
      d.action === "mark_cash_received" ||
      (d.notes !== undefined && d.notes.length >= 5),
    {
      message: "Provide a note or reason of at least 5 characters",
      path: ["notes"],
    },
  );

export const reconcilePaymentSchema = z.object({
  paymentId: uuidSchema,
  status: z.enum(["matched", "discrepancy", "waived"]),
  notes: z
    .string()
    .trim()
    .min(5, "Provide reconciliation notes of at least 5 characters")
    .max(500),
});

export type SubmitPaymentInput = z.infer<typeof submitPaymentSchema>;
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
export type ReconcilePaymentInput = z.infer<typeof reconcilePaymentSchema>;
