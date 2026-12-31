import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { uuidSchema } from "@/lib/validators/common";
import { recordAuditLog } from "@/services/audit.service";
import { requireRole } from "@/services/auth-context.service";

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(5).max(2000),
  targetRole: z.enum(["all", "customer", "owner"]).default("all"),
  endsAt: z.string().datetime({ offset: true }).optional().nullable(),
});

export const toggleAnnouncementSchema = z.object({
  id: uuidSchema,
  isActive: z.boolean(),
});

export const createPromotionSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,24}$/, "Promo code must be 3–24 uppercase letters/numbers"),
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().max(500).optional().nullable(),
  discountPercent: z.coerce.number().min(1).max(100),
  maxDiscountBdt: z
    .union([z.coerce.number().min(0).max(100000), z.literal(""), z.null()])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
  usageLimit: z
    .union([z.coerce.number().int().min(1).max(100000), z.literal(""), z.null()])
    .optional()
    .transform((v) => (v === "" || v === undefined ? null : v)),
  validUntil: z.string().datetime({ offset: true }).optional().nullable(),
});

export const togglePromotionSchema = z.object({
  id: uuidSchema,
  isActive: z.boolean(),
});

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  targetRole: "all" | "customer" | "owner";
  isActive: boolean;
  startsAt: string;
  endsAt: string | null;
  createdAt: string;
}

export interface PromotionItem {
  id: string;
  code: string;
  title: string;
  description: string | null;
  discountPercent: number;
  maxDiscountBdt: number | null;
  isActive: boolean;
  usageLimit: number | null;
  usageCount: number;
  validFrom: string;
  validUntil: string | null;
  createdAt: string;
}

export async function listCommunicationsForAdmin(): Promise<{
  announcements: AnnouncementItem[];
  promotions: PromotionItem[];
}> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const [annRes, promoRes] = await Promise.all([
    adminClient
      .from("announcements")
      .select("id, title, body, target_role, is_active, starts_at, ends_at, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
    adminClient
      .from("promotions")
      .select(
        "id, code, title, description, discount_percent, max_discount_bdt, is_active, usage_limit, usage_count, valid_from, valid_until, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (annRes.error) throw mapPostgresError(annRes.error);
  if (promoRes.error) throw mapPostgresError(promoRes.error);

  return {
    announcements: (annRes.data ?? []).map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      targetRole: a.target_role as "all" | "customer" | "owner",
      isActive: a.is_active,
      startsAt: a.starts_at,
      endsAt: a.ends_at,
      createdAt: a.created_at,
    })),
    promotions: (promoRes.data ?? []).map((p) => ({
      id: p.id,
      code: p.code,
      title: p.title,
      description: p.description,
      discountPercent: Number(p.discount_percent),
      maxDiscountBdt:
        p.max_discount_bdt !== null ? Number(p.max_discount_bdt) : null,
      isActive: p.is_active,
      usageLimit: p.usage_limit,
      usageCount: p.usage_count,
      validFrom: p.valid_from,
      validUntil: p.valid_until,
      createdAt: p.created_at,
    })),
  };
}

export async function createAnnouncementByAdmin(
  input: z.infer<typeof createAnnouncementSchema>,
) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient
    .from("announcements")
    .insert({
      title: input.title,
      body: input.body,
      target_role: input.targetRole,
      ends_at: input.endsAt ?? null,
      created_by: admin.id,
      is_active: true,
    })
    .select("id")
    .single();

  if (error) throw mapPostgresError(error);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "announcement.created",
    entityType: "announcements",
    entityId: data.id,
    afterState: { title: input.title, targetRole: input.targetRole },
    reason: "Admin published platform announcement",
  });

  return { id: data.id };
}

export async function toggleAnnouncementByAdmin(
  input: z.infer<typeof toggleAnnouncementSchema>,
) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { error } = await adminClient
    .from("announcements")
    .update({ is_active: input.isActive })
    .eq("id", input.id);

  if (error) throw mapPostgresError(error);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: input.isActive ? "announcement.activated" : "announcement.paused",
    entityType: "announcements",
    entityId: input.id,
    afterState: { isActive: input.isActive },
    reason: "Admin toggled announcement visibility",
  });

  return { id: input.id, isActive: input.isActive };
}

export async function createPromotionByAdmin(
  input: z.infer<typeof createPromotionSchema>,
) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient
    .from("promotions")
    .insert({
      code: input.code,
      title: input.title,
      description: input.description ?? null,
      discount_percent: input.discountPercent,
      max_discount_bdt: input.maxDiscountBdt,
      usage_limit: input.usageLimit,
      valid_until: input.validUntil ?? null,
      created_by: admin.id,
      is_active: true,
    })
    .select("id, code")
    .single();

  if (error) throw mapPostgresError(error);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "promotion.created",
    entityType: "promotions",
    entityId: data.id,
    afterState: { code: data.code, discountPercent: input.discountPercent },
    reason: "Admin created marketplace promotion",
  });

  return { id: data.id, code: data.code };
}

export async function togglePromotionByAdmin(
  input: z.infer<typeof togglePromotionSchema>,
) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { error } = await adminClient
    .from("promotions")
    .update({ is_active: input.isActive })
    .eq("id", input.id);

  if (error) throw mapPostgresError(error);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: input.isActive ? "promotion.activated" : "promotion.paused",
    entityType: "promotions",
    entityId: input.id,
    afterState: { isActive: input.isActive },
    reason: "Admin toggled promotion status",
  });

  return { id: input.id, isActive: input.isActive };
}
