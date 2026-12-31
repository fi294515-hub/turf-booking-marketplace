import { z } from "zod";

import {
  bdMobilePhoneSchema,
  bdtAmountSchema,
  dhakaDateSchema,
  positiveBdtAmountSchema,
  uuidSchema,
} from "@/lib/validators/common";

export const paymentMethodSchema = z.enum([
  "bkash",
  "nagad",
  "bank_transfer",
  "cash_at_venue",
  "other",
]);

export const turfPayloadSchema = z.object({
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
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  contactPhone: bdMobilePhoneSchema.optional(),
  turfType: z.string().trim().max(80).optional(),
  dimensions: z.string().trim().max(80).optional(),
  rules: z.string().trim().max(2000).optional(),
  basePriceBdt: bdtAmountSchema,
  slotDurationMinutes: z.union([
    z.literal(30),
    z.literal(60),
    z.literal(90),
    z.literal(120),
  ]),
});

export const blockedPeriodPayloadSchema = z
  .object({
    turfId: uuidSchema,
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    reason: z.string().trim().min(3).max(300),
    blockType: z
      .enum(["manual", "maintenance", "holiday", "private_event"])
      .default("manual"),
  })
  .refine((val) => new Date(val.endsAt) > new Date(val.startsAt), {
    message: "End time must be after start time",
    path: ["endsAt"],
  });

export const createBookingRequestSchema = z
  .object({
    turfId: uuidSchema,
    sessionDate: dhakaDateSchema,
    slotStart: z.string().datetime({ offset: true }),
    slotEnd: z.string().datetime({ offset: true }),
    idempotencyKey: z.string().trim().min(8).max(128),
    customerNotes: z.string().trim().max(500).optional(),
  })
  .refine((val) => new Date(val.slotEnd) > new Date(val.slotStart), {
    message: "Slot end time must be after slot start time",
    path: ["slotEnd"],
  });

export const submitCustomerPaymentSchema = z.object({
  bookingId: uuidSchema,
  paymentMethod: paymentMethodSchema,
  amountBdt: positiveBdtAmountSchema,
  transactionReference: z.string().trim().min(3).max(100).optional(),
  paidAt: z.string().datetime({ offset: true }).optional(),
  evidenceStoragePath: z.string().trim().max(500).optional(),
});

export const updatePlatformSettingSchema = z.object({
  key: z.string().trim().min(2).max(100),
  value: z.unknown(),
  reason: z.string().trim().min(3).max(300).optional(),
});
