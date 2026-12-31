import { z } from "zod";

import { dhakaDateSchema } from "@/lib/validators/common";

export const ANALYTICS_PRESETS = [
  "today",
  "yesterday",
  "last_7_days",
  "last_30_days",
  "this_month",
  "previous_month",
  "custom",
] as const;

export type AnalyticsPreset = (typeof ANALYTICS_PRESETS)[number];

export const ANALYTICS_DATE_BASES = [
  "created_at",
  "session_date",
  "payment_verified_at",
  "completed_at",
] as const;

export type AnalyticsDateBasis = (typeof ANALYTICS_DATE_BASES)[number];

export const ANALYTICS_EXPORT_SECTIONS = [
  "summary",
  "turfs",
  "owners",
  "areas",
  "peak-hours",
] as const;

export type AnalyticsExportSection = (typeof ANALYTICS_EXPORT_SECTIONS)[number];

export const ANALYTICS_PRESET_LABELS: Record<AnalyticsPreset, string> = {
  today: "Today (Dhaka)",
  yesterday: "Yesterday",
  last_7_days: "Last 7 Days",
  last_30_days: "Last 30 Days",
  this_month: "This Month",
  previous_month: "Previous Month",
  custom: "Custom Range",
};

export const ANALYTICS_DATE_BASIS_LABELS: Record<AnalyticsDateBasis, string> = {
  created_at: "Booking Creation Date",
  session_date: "Scheduled Session Date",
  payment_verified_at: "Payment Verification Date",
  completed_at: "Booking Completion Date",
};

export const analyticsQuerySchema = z
  .object({
    preset: z.enum(ANALYTICS_PRESETS).default("today"),
    basis: z.enum(ANALYTICS_DATE_BASES).default("created_at"),
    from: dhakaDateSchema.optional(),
    to: dhakaDateSchema.optional(),
  })
  .refine(
    (d) => {
      if (d.preset !== "custom") return true;
      return Boolean(d.from && d.to);
    },
    {
      message: "Custom date range requires both 'from' and 'to' YYYY-MM-DD dates",
      path: ["from"],
    },
  )
  .refine(
    (d) => {
      if (d.preset !== "custom" || !d.from || !d.to) return true;
      return d.from <= d.to;
    },
    {
      message: "'from' date must be on or before 'to' date",
      path: ["to"],
    },
  )
  .refine(
    (d) => {
      if (d.preset !== "custom" || !d.from || !d.to) return true;
      const start = new Date(`${d.from}T00:00:00+06:00`).getTime();
      const end = new Date(`${d.to}T00:00:00+06:00`).getTime();
      const days = Math.round((end - start) / (24 * 60 * 60 * 1000)) + 1;
      return days <= 366;
    },
    {
      message: "Custom date range cannot exceed 366 days",
      path: ["to"],
    },
  );

export const analyticsExportQuerySchema = analyticsQuerySchema.and(
  z.object({
    section: z.enum(ANALYTICS_EXPORT_SECTIONS).default("summary"),
  }),
);

export type AnalyticsQueryInput = z.infer<typeof analyticsQuerySchema>;
