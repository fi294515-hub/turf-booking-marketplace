import { z } from "zod";

import {
  bdMobilePhoneSchema,
  bdtAmountSchema,
  uuidSchema,
} from "@/lib/validators/common";

const hhmmRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const ownerUpdateTurfSchema = z.object({
  turfId: uuidSchema,
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(20).max(4000),
  address: z.string().trim().min(5).max(300),
  area: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(80),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  contactPhone: bdMobilePhoneSchema.optional().nullable().or(z.literal("")),
  turfType: z.string().trim().max(80).optional().nullable(),
  dimensions: z.string().trim().max(80).optional().nullable(),
  rules: z.string().trim().max(2000).optional().nullable(),
  basePriceBdt: bdtAmountSchema,
  slotDurationMinutes: z.coerce
    .number()
    .refine((v) => v === 30 || v === 60 || v === 90 || v === 120, {
      message: "Slot duration must be 30, 60, 90, or 120 minutes",
    }),
  facilities: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
});

export const operatingHourDaySchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    openTime: z.string().regex(hhmmRegex, "Use HH:MM format"),
    closeTime: z.string().regex(hhmmRegex, "Use HH:MM format"),
    isClosed: z.boolean(),
  })
  .refine((d) => d.isClosed || d.closeTime > d.openTime, {
    message: "Closing time must be after opening time",
    path: ["closeTime"],
  });

export const saveOperatingHoursSchema = z.object({
  turfId: uuidSchema,
  days: z
    .array(operatingHourDaySchema)
    .length(7)
    .refine((days) => new Set(days.map((d) => d.dayOfWeek)).size === 7, {
      message: "Operating hours must include each day of the week (0–6) once",
    }),
});

export const createPricingRuleSchema = z
  .object({
    turfId: uuidSchema,
    dayOfWeek: z.number().int().min(0).max(6).nullable().default(null),
    startTime: z.string().regex(hhmmRegex, "Use HH:MM format"),
    endTime: z.string().regex(hhmmRegex, "Use HH:MM format"),
    priceBdt: bdtAmountSchema,
    label: z.string().trim().min(2).max(80).optional().nullable(),
  })
  .refine((d) => d.endTime > d.startTime, {
    message: "End time must be after start time",
    path: ["endTime"],
  });

export const createBlockedPeriodSchema = z
  .object({
    turfId: uuidSchema,
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    reason: z.string().trim().min(3).max(300),
    blockType: z
      .enum(["manual", "maintenance", "holiday", "private_event"])
      .default("manual"),
  })
  .refine((d) => new Date(d.endsAt) > new Date(d.startsAt), {
    message: "End time must be after start time",
    path: ["endsAt"],
  });

export const turfImageMutationSchema = z.object({
  turfId: uuidSchema,
  imageId: uuidSchema,
  action: z.enum(["set_primary", "delete"]),
});

export const ALLOWED_TURF_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const MAX_TURF_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export type OwnerUpdateTurfInput = z.infer<typeof ownerUpdateTurfSchema>;
export type SaveOperatingHoursInput = z.infer<typeof saveOperatingHoursSchema>;
export type CreatePricingRuleInput = z.infer<typeof createPricingRuleSchema>;
export type CreateBlockedPeriodInput = z.infer<typeof createBlockedPeriodSchema>;
