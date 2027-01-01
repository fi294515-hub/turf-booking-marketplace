import "server-only";

import { revalidateTag } from "next/cache";

import { TURF_FACILITY_OPTIONS } from "@/lib/config/facilities";
import { NotFoundError, ValidationError, mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  AdminCreateTurfInput,
  ReassignTurfOwnerInput,
  ToggleTurfFeaturedInput,
  TurfApprovalActionInput,
} from "@/lib/validators/admin";
import { recordAuditLog } from "@/services/audit.service";
import { requireRole } from "@/services/auth-context.service";
import type { TurfApprovalStatus } from "@/types/domain";

export interface AdminTurfApprovalHistoryItem {
  id: string;
  fromStatus: TurfApprovalStatus | null;
  toStatus: TurfApprovalStatus;
  reason: string | null;
  actorName: string;
  createdAt: string;
}

export interface AdminTurfListItem {
  id: string;
  slug: string;
  name: string;
  area: string;
  city: string;
  address: string;
  basePriceBdt: number;
  slotDurationMinutes: number;
  approvalStatus: TurfApprovalStatus;
  isActive: boolean;
  isFeatured: boolean;
  rejectionReason: string | null;
  approvedAt: string | null;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  createdAt: string;
  approvalHistory: AdminTurfApprovalHistoryItem[];
}

export async function listTurfsForAdmin(filters?: {
  status?: string;
  search?: string;
}): Promise<AdminTurfListItem[]> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  let query = adminClient
    .from("turfs")
    .select(
      `
      id,
      slug,
      name,
      area,
      city,
      address,
      base_price_bdt,
      slot_duration_minutes,
      approval_status,
      is_active,
      is_featured,
      rejection_reason,
      approved_at,
      owner_id,
      created_at,
      owner:users!turfs_owner_id_fkey (
        id,
        full_name,
        email
      ),
      turf_approval_history (
        id,
        from_status,
        to_status,
        reason,
        created_at,
        actor:users!turf_approval_history_acted_by_fkey (
          full_name
        )
      )
    `,
    )
    .order("created_at", { ascending: false });

  if (
    filters?.status &&
    ["draft", "pending_review", "approved", "rejected", "suspended"].includes(
      filters.status,
    )
  ) {
    query = query.eq("approval_status", filters.status as TurfApprovalStatus);
  }

  const { data, error } = await query;
  if (error) throw mapPostgresError(error);

  const searchLower = filters?.search?.trim().toLowerCase() ?? "";

  const mapped: AdminTurfListItem[] = (data ?? []).map((row) => {
    const owner = row.owner as unknown as {
      id: string;
      full_name: string;
      email: string;
    } | null;

    const historyRows = (row.turf_approval_history ?? []) as unknown as {
      id: string;
      from_status: TurfApprovalStatus | null;
      to_status: TurfApprovalStatus;
      reason: string | null;
      created_at: string;
      actor: { full_name: string } | null;
    }[];

    const approvalHistory: AdminTurfApprovalHistoryItem[] = [...historyRows]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((h) => ({
        id: h.id,
        fromStatus: h.from_status,
        toStatus: h.to_status,
        reason: h.reason,
        actorName: h.actor?.full_name ?? "Administrator",
        createdAt: h.created_at,
      }));

    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      area: row.area,
      city: row.city,
      address: row.address,
      basePriceBdt: Number(row.base_price_bdt),
      slotDurationMinutes: row.slot_duration_minutes,
      approvalStatus: row.approval_status as TurfApprovalStatus,
      isActive: row.is_active,
      isFeatured: row.is_featured,
      rejectionReason: row.rejection_reason,
      approvedAt: row.approved_at,
      ownerId: row.owner_id,
      ownerName: owner?.full_name ?? "Unknown Owner",
      ownerEmail: owner?.email ?? "",
      createdAt: row.created_at,
      approvalHistory,
    };
  });

  if (!searchLower) return mapped;

  return mapped.filter(
    (item) =>
      item.name.toLowerCase().includes(searchLower) ||
      item.area.toLowerCase().includes(searchLower) ||
      item.city.toLowerCase().includes(searchLower) ||
      item.ownerName.toLowerCase().includes(searchLower),
  );
}

export async function createTurfByAdmin(input: AdminCreateTurfInput) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data: owner, error: ownerErr } = await adminClient
    .from("users")
    .select("id, role, status")
    .eq("id", input.ownerId)
    .maybeSingle();

  if (ownerErr) throw mapPostgresError(ownerErr);
  if (!owner || owner.role !== "owner") {
    throw new ValidationError(
      "Assigned owner account does not exist or does not hold the owner role.",
    );
  }

  const isImmediateApprove = input.initialStatus === "approved";

  if (isImmediateApprove) {
    const { data: ownerProfile } = await adminClient
      .from("owner_profiles")
      .select("verification_status, agreement_signed, business_name")
      .eq("user_id", input.ownerId)
      .maybeSingle();

    if (
      !ownerProfile ||
      ownerProfile.verification_status !== "verified" ||
      !ownerProfile.agreement_signed
    ) {
      throw new ValidationError(
        "Cannot immediately approve a turf for an unverified owner. Complete the 6-step Owner KYC/KYB checklist and signed Owner Agreement in Admin → Owners first, or create the turf as Pending Review.",
      );
    }
  }
  const nowIso = new Date().toISOString();

  const { data: created, error: insertError } = await adminClient
    .from("turfs")
    .insert({
      owner_id: input.ownerId,
      slug: input.slug,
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
      approval_status: input.initialStatus,
      is_active: isImmediateApprove,
      approved_by: isImmediateApprove ? admin.id : null,
      approved_at: isImmediateApprove ? nowIso : null,
    })
    .select("id, slug, name, approval_status")
    .single();

  if (insertError) throw mapPostgresError(insertError);

  // Insert facilities if selected
  if (input.facilities.length > 0) {
    const labelMap = new Map(TURF_FACILITY_OPTIONS.map((f) => [f.key, f.label]));
    const facilityRows = input.facilities.map((key) => ({
      turf_id: created.id,
      facility_key: key,
      label: labelMap.get(key) ?? key,
    }));
    const { error: facErr } = await adminClient
      .from("turf_facilities")
      .insert(facilityRows);
    if (facErr) throw mapPostgresError(facErr);
  }

  // Record initial approval history entry
  const { error: histErr } = await adminClient
    .from("turf_approval_history")
    .insert({
      turf_id: created.id,
      from_status: null,
      to_status: input.initialStatus,
      acted_by: admin.id,
      reason: isImmediateApprove
        ? "Created and approved by administrator"
        : "Created by administrator and queued for review",
    });
  if (histErr) throw mapPostgresError(histErr);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "turf.created",
    entityType: "turfs",
    entityId: created.id,
    afterState: {
      slug: created.slug,
      name: created.name,
      ownerId: input.ownerId,
      approvalStatus: created.approval_status,
    },
    reason: "Administrator created and assigned turf listing",
  });

  revalidateTag("public-turfs", "max");
  return created;
}

/**
 * Strictly admin-only turf approval, rejection, suspension, and reactivation.
 * Every transition records both `turf_approval_history` and immutable `audit_logs`.
 */
export async function transitionTurfApprovalByAdmin(
  input: TurfApprovalActionInput,
) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data: turf, error: fetchError } = await adminClient
    .from("turfs")
    .select("id, name, owner_id, approval_status, is_active")
    .eq("id", input.turfId)
    .maybeSingle();

  if (fetchError) throw mapPostgresError(fetchError);
  if (!turf) throw new NotFoundError("Turf listing not found.");

  if (input.action === "approve" || input.action === "reactivate") {
    const { data: ownerProfile } = await adminClient
      .from("owner_profiles")
      .select("verification_status, agreement_signed, business_name")
      .eq("user_id", turf.owner_id)
      .maybeSingle();

    if (
      !ownerProfile ||
      ownerProfile.verification_status !== "verified" ||
      !ownerProfile.agreement_signed
    ) {
      throw new ValidationError(
        `Turf "${turf.name}" cannot be published until owner "${ownerProfile?.business_name ?? "Assigned Owner"}" completes full KYC/KYB verification and signs the Owner Platform & Commission Agreement.`,
      );
    }
  }

  const fromStatus = turf.approval_status as TurfApprovalStatus;
  let nextStatus: TurfApprovalStatus;
  let nextActive: boolean;
  let nextRejectionReason: string | null = null;
  const nowIso = new Date().toISOString();

  switch (input.action) {
    case "approve":
      nextStatus = "approved";
      nextActive = true;
      break;
    case "reactivate":
      if (fromStatus !== "suspended" && fromStatus !== "rejected") {
        throw new ValidationError(
          "Only suspended or rejected turfs can be reactivated.",
        );
      }
      nextStatus = "approved";
      nextActive = true;
      break;
    case "reject":
      nextStatus = "rejected";
      nextActive = false;
      nextRejectionReason = input.reason ?? "Rejected by administrator";
      break;
    case "suspend":
      nextStatus = "suspended";
      nextActive = false;
      nextRejectionReason = input.reason ?? "Suspended by administrator";
      break;
  }

  const { error: updateError } = await adminClient
    .from("turfs")
    .update({
      approval_status: nextStatus,
      is_active: nextActive,
      approved_by: nextStatus === "approved" ? admin.id : undefined,
      approved_at: nextStatus === "approved" ? nowIso : undefined,
      rejection_reason: nextRejectionReason,
    })
    .eq("id", turf.id);

  if (updateError) throw mapPostgresError(updateError);

  const historyReason =
    input.reason ??
    (input.action === "approve"
      ? "Approved by administrator"
      : input.action === "reactivate"
        ? "Reactivated by administrator"
        : `Marked ${nextStatus} by administrator`);

  const { error: histError } = await adminClient
    .from("turf_approval_history")
    .insert({
      turf_id: turf.id,
      from_status: fromStatus,
      to_status: nextStatus,
      acted_by: admin.id,
      reason: historyReason,
    });

  if (histError) throw mapPostgresError(histError);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: `turf.${input.action}`,
    entityType: "turfs",
    entityId: turf.id,
    beforeState: { approvalStatus: fromStatus, isActive: turf.is_active },
    afterState: { approvalStatus: nextStatus, isActive: nextActive },
    reason: historyReason,
  });

  revalidateTag("public-turfs", "max");
  return {
    turfId: turf.id,
    approvalStatus: nextStatus,
    isActive: nextActive,
  };
}

export async function reassignTurfOwnerByAdmin(input: ReassignTurfOwnerInput) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const [turfRes, ownerRes] = await Promise.all([
    adminClient
      .from("turfs")
      .select("id, name, owner_id")
      .eq("id", input.turfId)
      .maybeSingle(),
    adminClient
      .from("users")
      .select("id, role, status")
      .eq("id", input.newOwnerId)
      .maybeSingle(),
  ]);

  if (turfRes.error) throw mapPostgresError(turfRes.error);
  if (ownerRes.error) throw mapPostgresError(ownerRes.error);
  if (!turfRes.data) throw new NotFoundError("Turf listing not found.");
  if (!ownerRes.data || ownerRes.data.role !== "owner") {
    throw new ValidationError("Target user must have the owner role.");
  }

  const { error: updateError } = await adminClient
    .from("turfs")
    .update({ owner_id: input.newOwnerId })
    .eq("id", input.turfId);

  if (updateError) throw mapPostgresError(updateError);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "turf.reassigned_owner",
    entityType: "turfs",
    entityId: input.turfId,
    beforeState: { ownerId: turfRes.data.owner_id },
    afterState: { ownerId: input.newOwnerId },
    reason: input.reason,
  });

  return { turfId: input.turfId, newOwnerId: input.newOwnerId };
}

export async function toggleTurfFeaturedByAdmin(input: ToggleTurfFeaturedInput) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data: turf, error: fetchError } = await adminClient
    .from("turfs")
    .select("id, is_featured, approval_status")
    .eq("id", input.turfId)
    .maybeSingle();

  if (fetchError) throw mapPostgresError(fetchError);
  if (!turf) throw new NotFoundError("Turf listing not found.");

  if (input.isFeatured && turf.approval_status !== "approved") {
    throw new ValidationError("Only approved turfs can be marked as featured.");
  }

  const { error: updateError } = await adminClient
    .from("turfs")
    .update({ is_featured: input.isFeatured })
    .eq("id", turf.id);

  if (updateError) throw mapPostgresError(updateError);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: input.isFeatured ? "turf.featured" : "turf.unfeatured",
    entityType: "turfs",
    entityId: turf.id,
    beforeState: { isFeatured: turf.is_featured },
    afterState: { isFeatured: input.isFeatured },
    reason: "Administrator updated featured turf status",
  });

  revalidateTag("public-turfs", "max");
  return { turfId: turf.id, isFeatured: input.isFeatured };
}
