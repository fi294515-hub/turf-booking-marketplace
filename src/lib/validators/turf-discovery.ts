import { z } from "zod";

import { dhakaDateSchema, uuidSchema } from "@/lib/validators/common";

export const turfSortValues = [
  "popular",
  "rating_desc",
  "price_asc",
  "price_desc",
  "newest",
] as const;

export type TurfSortOption = (typeof turfSortValues)[number];

export const turfSearchQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    city: z.string().trim().max(80).optional(),
    area: z.string().trim().max(100).optional(),
    minPrice: z.coerce.number().min(0).max(500000).optional(),
    maxPrice: z.coerce.number().min(0).max(500000).optional(),
    date: dhakaDateSchema.optional(),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Time must use valid 24-hour HH:MM format")
      .optional(),
    facilities: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
    sort: z.enum(turfSortValues).default("popular"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(30).default(12),
  })
  .refine(
    (q) =>
      q.minPrice === undefined ||
      q.maxPrice === undefined ||
      q.minPrice <= q.maxPrice,
    {
      message: "Minimum price cannot exceed maximum price",
      path: ["minPrice"],
    },
  );

export type TurfSearchQuery = z.infer<typeof turfSearchQuerySchema>;

export const favoriteToggleSchema = z.object({
  turfId: uuidSchema,
});
