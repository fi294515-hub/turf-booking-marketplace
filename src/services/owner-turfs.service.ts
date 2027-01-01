import "server-only";

import { randomUUID } from "crypto";
import { revalidateTag } from "next/cache";

import { TURF_FACILITY_OPTIONS } from "@/lib/config/facilities";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
  mapPostgresError,
} from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ALLOWED_TURF_IMAGE_MIME_TYPES,
  MAX_TURF_IMAGE_BYTES,
  type CreateBlockedPeriodInput,
  type CreatePricingRuleInput,
  type OwnerUpdateTurfInput,
  type SaveOperatingHoursInput,
} from "@/lib/validators/owner";
import { requireRole } from "@/services/auth-context.service";
import type { TurfApprovalStatus } from "@/types/domain";

export interface OwnerTurfDetail {
  id: string;
  slug: string;
  name: string;
  description: string;
  address: string;
  area: string;
  city: string;
  latitude: number;
  longitude: number;
  contactPhone: string | null;
  turfType: string | null;
  dimensions: string | null;
  rules: string | null;
  basePriceBdt: number;
  slotDurationMinutes: number;
  approvalStatus: TurfApprovalStatus;
  isActive: boolean;
  rejectionReason: string | null;
  images: {
    id: string;
    storagePath: string;
    publicUrl: string;
    altText: string | null;
    isPrimary: boolean;
    sortOrder: number;
  }[];
  facilities: string[];
  operatingHours: {
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  }[];
  pricingRules: {
    id: string;
    dayOfWeek: number | null;
    startTime: string;
    endTime: string;
    priceBdt: number;
    label: string | null;
  }[];
  blockedPeriods: {
    id: string;
    startsAt: string;
    endsAt: string;
    reason: string;
    blockType: string;
  }[];
}

async function assertOwnerOwnsTurf(turfId: string, ownerId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("turfs")
    .select("id, owner_id")
    .eq("id", turfId)
    .maybeSingle();

  if (error) throw mapPostgresError(error);
  if (!data) throw new NotFoundError("Assigned turf not found.");
  if (data.owner_id !== ownerId) {
    throw new ForbiddenError("You can only manage turfs assigned to your account.");
  }
  return supabase;
}

export async function listOwnerAssignedTurfs(): Promise<OwnerTurfDetail[]> {
  const owner = await requireRole(["owner"]);
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("turfs")
    .select(
      `
      id,
      slug,
      name,
      description,
      address,
      area,
      city,
      latitude,
      longitude,
      contact_phone,
      turf_type,
      dimensions,
      rules,
      base_price_bdt,
      slot_duration_minutes,
      approval_status,
      is_active,
      rejection_reason,
      turf_images (
        id,
        storage_path,
        public_url,
        alt_text,
        is_primary,
        sort_order
      ),
      turf_facilities (
        facility_key
      ),
      turf_operating_hours (
        day_of_week,
        open_time,
        close_time,
        is_closed
      ),
      turf_slots (
        id,
        day_of_week,
        start_time,
        end_time,
        price_bdt,
        label,
        is_active
      ),
      blocked_periods (
        id,
        starts_at,
        ends_at,
        reason,
        block_type
      )
    `,
    )
    .eq("owner_id", owner.id)
    .order("created_at", { ascending: false });

  if (error) throw mapPostgresError(error);

  return (data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    address: row.address,
    area: row.area,
    city: row.city,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    contactPhone: row.contact_phone,
    turfType: row.turf_type,
    dimensions: row.dimensions,
    rules: row.rules,
    basePriceBdt: Number(row.base_price_bdt),
    slotDurationMinutes: row.slot_duration_minutes,
    approvalStatus: row.approval_status as TurfApprovalStatus,
    isActive: row.is_active,
    rejectionReason: row.rejection_reason,
    images: [...(row.turf_images ?? [])]
      .sort((a, b) => {
        if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
        return a.sort_order - b.sort_order;
      })
      .map((img) => ({
        id: img.id,
        storagePath: img.storage_path,
        publicUrl: img.public_url,
        altText: img.alt_text,
        isPrimary: img.is_primary,
        sortOrder: img.sort_order,
      })),
    facilities: (row.turf_facilities ?? []).map((f) => f.facility_key),
    operatingHours: [...(row.turf_operating_hours ?? [])]
      .sort((a, b) => a.day_of_week - b.day_of_week)
      .map((h) => ({
        dayOfWeek: h.day_of_week,
        openTime: h.open_time.slice(0, 5),
        closeTime: h.close_time.slice(0, 5),
        isClosed: h.is_closed,
      })),
    pricingRules: (row.turf_slots ?? [])
      .filter((s) => s.is_active)
      .map((s) => ({
        id: s.id,
        dayOfWeek: s.day_of_week,
        startTime: s.start_time.slice(0, 5),
        endTime: s.end_time.slice(0, 5),
        priceBdt: Number(s.price_bdt),
        label: s.label,
      })),
    blockedPeriods: [...(row.blocked_periods ?? [])]
      .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
      .slice(0, 30)
      .map((bp) => ({
        id: bp.id,
        startsAt: bp.starts_at,
        endsAt: bp.ends_at,
        reason: bp.reason,
        blockType: bp.block_type,
      })),
  }));
}

export async function updateOwnerTurf(input: OwnerUpdateTurfInput) {
  const owner = await requireRole(["owner"]);
  const supabase = await assertOwnerOwnsTurf(input.turfId, owner.id);

  // Inspect current turf state to detect sensitive listing edits (PRD 5.2)
  const { data: beforeTurf, error: beforeErr } = await supabase
    .from("turfs")
    .select(
      "name, address, area, city, latitude, longitude, base_price_bdt, slot_duration_minutes, approval_status",
    )
    .eq("id", input.turfId)
    .eq("owner_id", owner.id)
    .single();

  if (beforeErr) throw mapPostgresError(beforeErr);

  const sensitiveChanged =
    beforeTurf.approval_status === "approved" &&
    (beforeTurf.name !== input.name ||
      beforeTurf.address !== input.address ||
      beforeTurf.area !== input.area ||
      beforeTurf.city !== input.city ||
      Number(beforeTurf.latitude) !== Number(input.latitude) ||
      Number(beforeTurf.longitude) !== Number(input.longitude) ||
      Number(beforeTurf.base_price_bdt) !== Number(input.basePriceBdt) ||
      beforeTurf.slot_duration_minutes !== input.slotDurationMinutes);

  // Fail closed BEFORE mutating sensitive listing fields if service-role client is unconfigured,
  // so sensitive edits can never silently bypass administrator re-approval policy.
  const adminClientForReapproval = sensitiveChanged
    ? createSupabaseAdminClient()
    : null;

  // Owners update editable facility info only; approval_status/is_active/is_featured
  // are protected by RLS and DB trigger turfs_guard_privileged_columns.
  const { error: updateError } = await supabase
    .from("turfs")
    .update({
      name: input.name,
      description: input.description,
      address: input.address,
      area: input.area,
      city: input.city,
      latitude: input.latitude,
      longitude: input.longitude,
      contact_phone: input.contactPhone || null,
      turf_type: input.turfType || null,
      dimensions: input.dimensions || null,
      rules: input.rules || null,
      base_price_bdt: Number(input.basePriceBdt),
      slot_duration_minutes: input.slotDurationMinutes,
    })
    .eq("id", input.turfId)
    .eq("owner_id", owner.id);

  if (updateError) throw mapPostgresError(updateError);

  const { error: delFacErr } = await supabase
    .from("turf_facilities")
    .delete()
    .eq("turf_id", input.turfId);

  if (delFacErr) throw mapPostgresError(delFacErr);

  if (input.facilities.length > 0) {
    const labelMap = new Map(TURF_FACILITY_OPTIONS.map((f) => [f.key, f.label]));
    const { error: insFacErr } = await supabase.from("turf_facilities").insert(
      input.facilities.map((key) => ({
        turf_id: input.turfId,
        facility_key: key,
        label: labelMap.get(key) ?? key,
      })),
    );
    if (insFacErr) throw mapPostgresError(insFacErr);
  }

  let reapprovalRequired = false;
  if (sensitiveChanged && adminClientForReapproval) {
    const adminClient = adminClientForReapproval;
    const { data: policyRow } = await adminClient
      .from("platform_settings")
      .select("value")
      .eq("key", "listing_approval_policy")
      .maybeSingle();

    const policy = (policyRow?.value ?? {}) as {
      requireReapprovalOnSensitiveEdit?: boolean;
    };

    if (policy.requireReapprovalOnSensitiveEdit) {
      reapprovalRequired = true;
      await adminClient
        .from("turfs")
        .update({ approval_status: "pending_review", is_active: false })
        .eq("id", input.turfId);

      await adminClient.from("turf_approval_history").insert({
        turf_id: input.turfId,
        from_status: "approved",
        to_status: "pending_review",
        acted_by: owner.id,
        reason:
          "Owner modified sensitive listing fields (name/address/coordinates/pricing); queued for admin re-approval",
      });
    }
  }

  revalidateTag("public-turfs", "max");
  return { turfId: input.turfId, updated: true, reapprovalRequired };
}

export async function saveOwnerOperatingHours(input: SaveOperatingHoursInput) {
  const owner = await requireRole(["owner"]);
  const supabase = await assertOwnerOwnsTurf(input.turfId, owner.id);

  const rows = input.days.map((d) => ({
    turf_id: input.turfId,
    day_of_week: d.dayOfWeek,
    open_time: d.openTime,
    close_time: d.closeTime,
    is_closed: d.isClosed,
  }));

  const { error } = await supabase
    .from("turf_operating_hours")
    .upsert(rows, { onConflict: "turf_id,day_of_week" });

  if (error) throw mapPostgresError(error);
  revalidateTag("public-turfs", "max");
  return { turfId: input.turfId, saved: true };
}

export async function createOwnerPricingRule(input: CreatePricingRuleInput) {
  const owner = await requireRole(["owner"]);
  const supabase = await assertOwnerOwnsTurf(input.turfId, owner.id);

  const { data, error } = await supabase
    .from("turf_slots")
    .insert({
      turf_id: input.turfId,
      day_of_week: input.dayOfWeek,
      start_time: input.startTime,
      end_time: input.endTime,
      price_bdt: Number(input.priceBdt),
      label: input.label || null,
      is_active: true,
    })
    .select("id")
    .single();

  if (error) throw mapPostgresError(error);
  return { id: data.id };
}

export async function deleteOwnerPricingRule(turfId: string, ruleId: string) {
  const owner = await requireRole(["owner"]);
  const supabase = await assertOwnerOwnsTurf(turfId, owner.id);

  const { error } = await supabase
    .from("turf_slots")
    .delete()
    .eq("id", ruleId)
    .eq("turf_id", turfId);

  if (error) throw mapPostgresError(error);
  return { deleted: true };
}

export async function createOwnerBlockedPeriod(
  input: CreateBlockedPeriodInput,
) {
  const owner = await requireRole(["owner"]);
  const supabase = await assertOwnerOwnsTurf(input.turfId, owner.id);

  // PostgreSQL trigger `blocked_periods_no_confirmed_overlap` blocks overlaps
  // with existing confirmed bookings (SQLSTATE 23P01 -> 409 ConflictError).
  const { data, error } = await supabase
    .from("blocked_periods")
    .insert({
      turf_id: input.turfId,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      reason: input.reason,
      block_type: input.blockType,
      created_by: owner.id,
    })
    .select("id")
    .single();

  if (error) throw mapPostgresError(error);
  return { id: data.id };
}

export async function deleteOwnerBlockedPeriod(
  turfId: string,
  periodId: string,
) {
  const owner = await requireRole(["owner"]);
  const supabase = await assertOwnerOwnsTurf(turfId, owner.id);

  const { error } = await supabase
    .from("blocked_periods")
    .delete()
    .eq("id", periodId)
    .eq("turf_id", turfId);

  if (error) throw mapPostgresError(error);
  return { deleted: true };
}

function detectImageMimeFromBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function uploadOwnerTurfImage(params: {
  turfId: string;
  file: File;
  altText?: string;
}) {
  const owner = await requireRole(["owner"]);
  const supabase = await assertOwnerOwnsTurf(params.turfId, owner.id);

  if (!ALLOWED_TURF_IMAGE_MIME_TYPES.has(params.file.type)) {
    throw new ValidationError(
      "Unsupported image format. Upload JPEG, PNG, or WebP files only.",
    );
  }
  if (params.file.size === 0 || params.file.size > MAX_TURF_IMAGE_BYTES) {
    throw new ValidationError("Image must be between 1 byte and 5 MB.");
  }

  const buffer = Buffer.from(await params.file.arrayBuffer());
  const detectedMime = detectImageMimeFromBytes(buffer);
  if (!detectedMime || !ALLOWED_TURF_IMAGE_MIME_TYPES.has(detectedMime)) {
    throw new ValidationError(
      "File content does not match a valid JPEG, PNG, or WebP image.",
    );
  }

  const ext =
    detectedMime === "image/png"
      ? "png"
      : detectedMime === "image/webp"
        ? "webp"
        : "jpg";
  const storagePath = `${params.turfId}/${randomUUID()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("turf-images")
    .upload(storagePath, buffer, {
      contentType: detectedMime,
      upsert: false,
    });

  if (uploadError) {
    throw new ValidationError(`Image upload failed: ${uploadError.message}`);
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from("turf-images").getPublicUrl(storagePath);

  const { count } = await supabase
    .from("turf_images")
    .select("id", { count: "exact", head: true })
    .eq("turf_id", params.turfId);

  const isFirst = (count ?? 0) === 0;

  const { data: created, error: insertError } = await supabase
    .from("turf_images")
    .insert({
      turf_id: params.turfId,
      storage_path: storagePath,
      public_url: publicUrl,
      alt_text: params.altText?.trim() || null,
      is_primary: isFirst,
      sort_order: count ?? 0,
    })
    .select("id, public_url, is_primary")
    .single();

  if (insertError) {
    await supabase.storage.from("turf-images").remove([storagePath]);
    throw mapPostgresError(insertError);
  }

  return created;
}

export async function mutateOwnerTurfImage(params: {
  turfId: string;
  imageId: string;
  action: "set_primary" | "delete";
}) {
  const owner = await requireRole(["owner"]);
  const supabase = await assertOwnerOwnsTurf(params.turfId, owner.id);

  const { data: image, error: fetchError } = await supabase
    .from("turf_images")
    .select("id, storage_path, is_primary")
    .eq("id", params.imageId)
    .eq("turf_id", params.turfId)
    .maybeSingle();

  if (fetchError) throw mapPostgresError(fetchError);
  if (!image) throw new NotFoundError("Turf image not found.");

  if (params.action === "set_primary") {
    const { error: resetErr } = await supabase
      .from("turf_images")
      .update({ is_primary: false })
      .eq("turf_id", params.turfId);
    if (resetErr) throw mapPostgresError(resetErr);

    const { error: setErr } = await supabase
      .from("turf_images")
      .update({ is_primary: true })
      .eq("id", params.imageId)
      .eq("turf_id", params.turfId);
    if (setErr) throw mapPostgresError(setErr);

    return { updated: true };
  }

  const { error: delRowErr } = await supabase
    .from("turf_images")
    .delete()
    .eq("id", params.imageId)
    .eq("turf_id", params.turfId);
  if (delRowErr) throw mapPostgresError(delRowErr);

  await supabase.storage.from("turf-images").remove([image.storage_path]);

  // If the deleted image was primary, promote the earliest remaining photo
  if (image.is_primary) {
    const { data: nextImg } = await supabase
      .from("turf_images")
      .select("id")
      .eq("turf_id", params.turfId)
      .order("sort_order", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (nextImg) {
      await supabase
        .from("turf_images")
        .update({ is_primary: true })
        .eq("id", nextImg.id);
    }
  }

  return { deleted: true };
}
