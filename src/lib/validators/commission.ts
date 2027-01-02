import { z } from "zod";

import {
  dhakaDateSchema,
  positiveBdtAmountSchema,
  uuidSchema,
} from "@/lib/validators/common";

export const generateStatementsSchema = z.object({
  statementMonth: z
    .string()
    .regex(
      /^\d{4}-(0[1-9]|1[0-2])$/,
      "Statement month must use valid YYYY-MM format (01–12)",
    ),
});

export const commissionAccountingPolicySchema = z.object({
  accrualTrigger: z.enum(["payment_verified", "booking_completed"]),
  reverseOnCancellation: z.boolean(),
  reverseOnRefundApproved: z.boolean(),
  noShowCommissionRule: z.enum(["keep_accrual", "reverse_accrual"]),
  requireSessionEndForCompletion: z.boolean(),
});

export const commissionAdjustmentSchema = z
  .object({
    ownerId: uuidSchema,
    entryType: z.enum(["adjustment", "reversal"]),
    amountBdt: z
      .union([z.number(), z.string()])
      .transform((val) =>
        typeof val === "number" ? val.toFixed(2) : val.trim(),
      )
      .refine(
        (val) => /^-?\d{1,8}(?:\.\d{1,2})?$/.test(val),
        "Amount must have up to 2 decimal places and stay within BDT limits",
      )
      .transform((val) => Number(val))
      .refine(
        (val) =>
          Number.isFinite(val) &&
          val !== 0 &&
          Math.abs(val) <= 10_000_000,
        {
          message: "Amount must be a non-zero number within ±10,000,000 BDT",
        },
      ),
    reason: z
      .string()
      .trim()
      .min(5, "Provide an audit reason of at least 5 characters")
      .max(500),
    bookingId: uuidSchema.optional().nullable(),
    statementId: uuidSchema.optional().nullable(),
    idempotencyKey: z.string().trim().min(8).max(120).optional().nullable(),
  })
  .refine((d) => d.entryType !== "reversal" || d.amountBdt < 0, {
    message: "Reversal amount must be negative (e.g. -200)",
    path: ["amountBdt"],
  });

export const ownerSubmitSettlementSchema = z.object({
  amountBdt: positiveBdtAmountSchema,
  paymentMethod: z.enum(["bkash", "nagad", "bank_transfer", "other"]),
  transactionReference: z
    .string()
    .trim()
    .min(3, "Enter a valid transaction reference")
    .max(100),
  statementId: uuidSchema.optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(120).optional().nullable(),
});

export const adminConfirmSettlementSchema = z
  .object({
    commissionPaymentId: uuidSchema,
    decision: z.enum(["confirm", "reject"]),
    notes: z.string().trim().max(500).optional(),
  })
  .refine(
    (d) =>
      d.decision === "confirm" ||
      (d.notes !== undefined && d.notes.length >= 5),
    {
      message: "Provide a rejection reason of at least 5 characters",
      path: ["notes"],
    },
  );

export const adminReverseSettlementSchema = z.object({
  commissionPaymentId: uuidSchema,
  reason: z
    .string()
    .trim()
    .min(5, "Provide a settlement reversal reason of at least 5 characters")
    .max(500),
});

export const updateGlobalPoliciesSchema = z.object({
  defaultCommissionPercent: z.coerce.number().min(0).max(50).optional(),
  ownerResponseDeadlineMinutes: z.coerce.number().int().min(1).max(1440).optional(),
  customerPaymentDeadlineMinutes: z.coerce.number().int().min(1).max(1440).optional(),
  cashAtVenueEnabled: z.boolean().optional(),
  commissionAccountingPolicy: commissionAccountingPolicySchema.optional(),
  reason: z
    .string()
    .trim()
    .min(10, "Provide an audit reason of at least 10 characters")
    .max(300),
});

export const updateOwnerCommissionRateSchema = z.object({
  ownerId: uuidSchema,
  customCommissionRate: z
    .union([z.number(), z.string(), z.null()])
    .transform((val) => {
      if (val === null || val === "") return null;
      const num = typeof val === "number" ? val : Number(val);
      return Number.isFinite(num) ? num : Number.NaN;
    })
    .refine(
      (val) => val === null || (Number.isFinite(val) && val >= 0 && val <= 50),
      "Custom commission rate must be between 0 and 50%",
    ),
  customCommissionEffectiveFrom: dhakaDateSchema
    .optional()
    .nullable()
    .or(z.literal("")),
  reason: z.string().trim().min(5, "Provide an audit reason").max(300),
});

export type GenerateStatementsInput = z.infer<typeof generateStatementsSchema>;
export type CommissionAdjustmentInput = z.infer<typeof commissionAdjustmentSchema>;
export type OwnerSubmitSettlementInput = z.infer<typeof ownerSubmitSettlementSchema>;
export type AdminConfirmSettlementInput = z.infer<typeof adminConfirmSettlementSchema>;
export type AdminReverseSettlementInput = z.infer<typeof adminReverseSettlementSchema>;
export type CommissionAccountingPolicy = z.infer<typeof commissionAccountingPolicySchema>;
export type UpdateGlobalPoliciesInput = z.infer<typeof updateGlobalPoliciesSchema>;
export type UpdateOwnerCommissionRateInput = z.infer<
  typeof updateOwnerCommissionRateSchema
>;
