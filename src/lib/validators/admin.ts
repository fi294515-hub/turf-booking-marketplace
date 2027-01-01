import { z } from "zod";

import {
  bdMobilePhoneSchema,
  bdtAmountSchema,
  dhakaDateSchema,
  uuidSchema,
} from "@/lib/validators/common";

export const OWNER_VERIFICATION_DOC_TYPES = [
  "nid_front",
  "nid_back",
  "trade_license",
  "venue_ownership_or_lease",
  "payout_account_proof",
  "signed_agreement",
] as const;

export type OwnerVerificationDocType =
  (typeof OWNER_VERIFICATION_DOC_TYPES)[number];

export const verifyOwnerSchema = z
  .object({
    ownerId: uuidSchema,
    decision: z.enum(["verified", "rejected"]),
    notes: z.string().trim().max(500).optional(),
    nidVerified: z.boolean().optional(),
    phoneVerified: z.boolean().optional(),
    businessDocVerified: z.boolean().optional(),
    venuePhysicallyVerified: z.boolean().optional(),
    venueVerificationMethod: z
      .enum(["site_visit", "live_video", "geo_tagged_docs"])
      .optional()
      .nullable(),
    payoutAccountVerified: z.boolean().optional(),
    agreementSigned: z.boolean().optional(),
    agreementVersion: z.string().trim().max(40).optional(),
  })
  .refine(
    (d) => d.decision === "verified" || (d.notes !== undefined && d.notes.length >= 5),
    {
      message: "Provide a rejection note of at least 5 characters",
      path: ["notes"],
    },
  )
  .refine(
    (d) =>
      d.decision !== "verified" ||
      (d.nidVerified === true &&
        d.phoneVerified === true &&
        d.businessDocVerified === true &&
        d.venuePhysicallyVerified === true &&
        d.payoutAccountVerified === true &&
        d.agreementSigned === true),
    {
      message:
        "All 6 KYC/KYB checks (NID, phone, business/ownership doc, physical venue, payout account, and signed owner-platform agreement) must be completed before verifying an owner.",
      path: ["decision"],
    },
  );

export const ownerSignAgreementSchema = z.object({
  agreementVersion: z.string().trim().min(3).max(40).default("2026-v1"),
  acceptedCommissionTerms: z.literal(true, {
    message:
      "You must explicitly accept the TurfBD Owner Platform & Commission Terms.",
  }),
});

export const reviewCollusionSignalSchema = z.object({
  signalId: uuidSchema,
  status: z.enum(["reviewing", "dismissed", "actioned"]),
  notes: z.string().trim().min(5, "Provide review notes (min 5 chars)").max(500),
});

export const updateOwnerProfileSchema = z.object({
  ownerId: uuidSchema,
  fullName: z.string().trim().min(2).max(100).optional(),
  businessName: z.string().trim().min(2).max(150),
  businessPhone: bdMobilePhoneSchema,
  businessAddress: z.string().trim().max(300).optional().nullable(),
  city: z.string().trim().min(2).max(80).default("Dhaka"),
  tradeLicenseNumber: z.string().trim().max(100).optional().nullable(),
  nidNumber: z.string().trim().max(60).optional().nullable(),
  payoutBkashNumber: bdMobilePhoneSchema.optional().nullable().or(z.literal("")),
  payoutNagadNumber: bdMobilePhoneSchema.optional().nullable().or(z.literal("")),
  payoutBankDetails: z.string().trim().max(300).optional().nullable().or(z.literal("")),
  customCommissionRate: z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null || val === "") return null;
      const num = typeof val === "number" ? val : Number(val);
      return Number.isFinite(num) ? num : Number.NaN;
    })
    .refine(
      (val) => val === null || (Number.isFinite(val) && val >= 0 && val <= 100),
      "Custom commission rate must be between 0 and 100",
    ),
  customCommissionEffectiveFrom: dhakaDateSchema
    .optional()
    .nullable()
    .or(z.literal("")),
});

export const adminCreateTurfSchema = z.object({
  ownerId: uuidSchema,
  name: z.string().trim().min(3).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case")
    .min(3)
    .max(120),
  description: z.string().trim().min(20).max(4000),
  address: z.string().trim().min(5).max(300),
  area: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(80).default("Dhaka"),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  contactPhone: bdMobilePhoneSchema.optional().or(z.literal("")),
  turfType: z.string().trim().max(80).optional(),
  dimensions: z.string().trim().max(80).optional(),
  rules: z.string().trim().max(2000).optional(),
  basePriceBdt: bdtAmountSchema,
  slotDurationMinutes: z.coerce
    .number()
    .refine((v) => v === 30 || v === 60 || v === 90 || v === 120, {
      message: "Slot duration must be 30, 60, 90, or 120 minutes",
    })
    .default(60),
  facilities: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  initialStatus: z.enum(["pending_review", "approved"]).default("pending_review"),
});

export const turfApprovalActionSchema = z
  .object({
    turfId: uuidSchema,
    action: z.enum(["approve", "reject", "suspend", "reactivate"]),
    reason: z.string().trim().max(500).optional(),
  })
  .refine(
    (d) =>
      d.action === "approve" ||
      d.action === "reactivate" ||
      (d.reason !== undefined && d.reason.length >= 5),
    {
      message: "Provide a reason of at least 5 characters for rejecting or suspending a turf",
      path: ["reason"],
    },
  );

export const reassignTurfOwnerSchema = z.object({
  turfId: uuidSchema,
  newOwnerId: uuidSchema,
  reason: z.string().trim().min(5).max(400),
});

export const toggleTurfFeaturedSchema = z.object({
  turfId: uuidSchema,
  isFeatured: z.boolean(),
});

export type VerifyOwnerInput = z.infer<typeof verifyOwnerSchema>;
export type UpdateOwnerProfileInput = z.infer<typeof updateOwnerProfileSchema>;
export type AdminCreateTurfInput = z.infer<typeof adminCreateTurfSchema>;
export type TurfApprovalActionInput = z.infer<typeof turfApprovalActionSchema>;
export type ReassignTurfOwnerInput = z.infer<typeof reassignTurfOwnerSchema>;
export type ToggleTurfFeaturedInput = z.infer<typeof toggleTurfFeaturedSchema>;
