import { z } from "zod";

import { dhakaDateSchema, uuidSchema } from "@/lib/validators/common";

export const createBookingSchema = z
  .object({
    turfId: uuidSchema,
    sessionDate: dhakaDateSchema,
    slotStart: z.string().datetime({ offset: true }),
    slotEnd: z.string().datetime({ offset: true }),
    idempotencyKey: z.string().trim().min(8).max(128),
    customerNotes: z.string().trim().max(500).optional().nullable(),
  })
  .refine((d) => new Date(d.slotEnd) > new Date(d.slotStart), {
    message: "Slot end time must be after slot start time",
    path: ["slotEnd"],
  });

export const ownerRespondBookingSchema = z
  .object({
    bookingId: uuidSchema,
    decision: z.enum(["accept", "reject"]),
    reason: z.string().trim().max(500).optional(),
  })
  .refine(
    (d) =>
      d.decision === "accept" ||
      (d.reason !== undefined && d.reason.length >= 5),
    {
      message: "Provide a rejection reason of at least 5 characters",
      path: ["reason"],
    },
  );

export const customerCancelBookingSchema = z.object({
  bookingId: uuidSchema,
  reason: z
    .string()
    .trim()
    .min(5, "Provide a cancellation reason of at least 5 characters")
    .max(500),
});

export const decideCancellationSchema = z.object({
  cancellationRequestId: uuidSchema,
  decision: z.enum(["approve", "reject"]),
  notes: z.string().trim().max(500).optional(),
});

export const completeBookingSchema = z.object({
  bookingId: uuidSchema,
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type OwnerRespondBookingInput = z.infer<typeof ownerRespondBookingSchema>;
export type CustomerCancelBookingInput = z.infer<typeof customerCancelBookingSchema>;
export type DecideCancellationInput = z.infer<typeof decideCancellationSchema>;
export type CompleteBookingInput = z.infer<typeof completeBookingSchema>;
