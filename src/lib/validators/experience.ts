import { z } from "zod";

import {
  bdMobilePhoneSchema,
  positiveBdtAmountSchema,
  uuidSchema,
} from "@/lib/validators/common";

export const markNotificationsReadSchema = z.object({
  notificationId: uuidSchema.optional(),
});

export const updateCustomerProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name").max(100),
  phone: bdMobilePhoneSchema.optional().nullable().or(z.literal("")),
  preferredCity: z.string().trim().min(2).max(80).default("Dhaka"),
  preferredArea: z.string().trim().max(100).optional().nullable(),
});

export const submitReviewSchema = z.object({
  bookingId: uuidSchema,
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(1200).optional().nullable(),
});

export const ownerRespondReviewSchema = z.object({
  reviewId: uuidSchema,
  response: z
    .string()
    .trim()
    .min(3, "Response must be at least 3 characters")
    .max(1000),
});

export const reportReviewSchema = z.object({
  reviewId: uuidSchema,
  reason: z
    .string()
    .trim()
    .min(5, "Provide a brief reason for reporting (at least 5 characters)")
    .max(400),
});

export const adminModerateReviewSchema = z.object({
  reviewId: uuidSchema,
  moderationStatus: z.enum(["published", "flagged", "hidden", "removed"]),
  reason: z.string().trim().min(5, "Provide an audit reason").max(400),
});

export const submitRefundRequestSchema = z.object({
  bookingId: uuidSchema,
  amountBdt: positiveBdtAmountSchema,
  reason: z
    .string()
    .trim()
    .min(10, "Describe your refund request (at least 10 characters)")
    .max(1000),
});

export const adminDecideRefundSchema = z.object({
  refundRequestId: uuidSchema,
  decision: z.enum(["approved", "rejected", "processed"]),
  resolutionNotes: z
    .string()
    .trim()
    .min(5, "Provide resolution notes (at least 5 characters)")
    .max(1000),
});

export const DISPUTE_CATEGORY_LABELS = {
  general: "General Booking Issue",
  payment_issue: "Direct Payment Disagreement",
  facility_issue: "Turf Condition / Facility Issue",
  no_show_dispute: "No-Show Disagreement",
  off_platform_solicitation:
    "Off-Platform Bypass / Owner Asked to Cancel & Pay Outside TurfBD",
  cancellation_refund: "Cancellation / Refund Policy Issue",
} as const;

export type DisputeCategory = keyof typeof DISPUTE_CATEGORY_LABELS;

export const openDisputeSchema = z.object({
  bookingId: uuidSchema,
  category: z
    .enum([
      "general",
      "payment_issue",
      "facility_issue",
      "no_show_dispute",
      "off_platform_solicitation",
      "cancellation_refund",
    ])
    .default("general"),
  subject: z.string().trim().min(5, "Enter a clear subject").max(160),
  description: z
    .string()
    .trim()
    .min(15, "Provide full details of the issue (at least 15 characters)")
    .max(2000),
});

export const ownerRespondDisputeSchema = z.object({
  disputeId: uuidSchema,
  ownerResponse: z
    .string()
    .trim()
    .min(10, "Provide a response of at least 10 characters")
    .max(2000),
});

export const adminResolveDisputeSchema = z
  .object({
    disputeId: uuidSchema,
    status: z.enum(["under_review", "resolved", "closed"]),
    resolution: z.string().trim().max(2000).optional(),
    internalNotes: z.string().trim().max(2000).optional(),
  })
  .refine(
    (d) =>
      d.status === "under_review" ||
      (d.resolution !== undefined && d.resolution.length >= 10),
    {
      message: "Provide a resolution summary of at least 10 characters",
      path: ["resolution"],
    },
  );

export type UpdateCustomerProfileInput = z.infer<
  typeof updateCustomerProfileSchema
>;
export type SubmitReviewInput = z.infer<typeof submitReviewSchema>;
export type OwnerRespondReviewInput = z.infer<typeof ownerRespondReviewSchema>;
export type ReportReviewInput = z.infer<typeof reportReviewSchema>;
export type AdminModerateReviewInput = z.infer<typeof adminModerateReviewSchema>;
export type SubmitRefundRequestInput = z.infer<typeof submitRefundRequestSchema>;
export type AdminDecideRefundInput = z.infer<typeof adminDecideRefundSchema>;
export type OpenDisputeInput = z.infer<typeof openDisputeSchema>;
export type OwnerRespondDisputeInput = z.infer<typeof ownerRespondDisputeSchema>;
export type AdminResolveDisputeInput = z.infer<typeof adminResolveDisputeSchema>;
