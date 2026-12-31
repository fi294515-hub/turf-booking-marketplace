import "server-only";

import { NotFoundError, ValidationError, mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  UpdateOwnerProfileInput,
  VerifyOwnerInput,
} from "@/lib/validators/admin";
import { recordAuditLog } from "@/services/audit.service";
import { requireRole } from "@/services/auth-context.service";
import type { AccountStatus } from "@/types/domain";

function formatBankDetailsText(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === "string") return raw.trim() || null;
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.instructions === "string" && obj.instructions.trim()) {
      return obj.instructions.trim();
    }
    const parts = [
      obj.bankName,
      obj.branch,
      obj.accountName,
      obj.accountNumber ? `A/C ${obj.accountNumber}` : null,
    ].filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    return parts.length > 0 ? parts.join(" · ") : null;
  }
  return null;
}

export interface AdminOwnerListItem {
  userId: string;
  email: string;
  fullName: string;
  phone: string | null;
  accountStatus: AccountStatus;
  suspendedReason: string | null;
  businessName: string;
  businessPhone: string;
  businessAddress: string | null;
  city: string;
  tradeLicenseNumber: string | null;
  nidNumber: string | null;
  payoutBkashNumber: string | null;
  payoutNagadNumber: string | null;
  payoutBankDetails: string | null;
  verificationStatus: "pending" | "verified" | "rejected";
  verificationNotes: string | null;
  verifiedAt: string | null;
  customCommissionRate: number | null;
  customCommissionEffectiveFrom: string | null;
  turfCount: number;
  createdAt: string;
}

export async function listOwnersForAdmin(filters?: {
  verificationStatus?: string;
  search?: string;
}): Promise<AdminOwnerListItem[]> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  let query = adminClient
    .from("owner_profiles")
    .select(
      `
      user_id,
      business_name,
      business_phone,
      business_address,
      city,
      trade_license_number,
      nid_number,
      payout_bkash_number,
      payout_nagad_number,
      payout_bank_details,
      verification_status,
      verification_notes,
      verified_at,
      custom_commission_rate,
      custom_commission_effective_from,
      created_at,
      users!owner_profiles_user_id_fkey (
        id,
        email,
        full_name,
        phone,
        status,
        suspended_reason
      )
    `,
    )
    .order("created_at", { ascending: false });

  if (
    filters?.verificationStatus &&
    ["pending", "verified", "rejected"].includes(filters.verificationStatus)
  ) {
    query = query.eq("verification_status", filters.verificationStatus);
  }

  const [ownersRes, turfsRes] = await Promise.all([
    query,
    adminClient.from("turfs").select("owner_id"),
  ]);

  if (ownersRes.error) throw mapPostgresError(ownersRes.error);
  if (turfsRes.error) throw mapPostgresError(turfsRes.error);

  const turfCountByOwner = new Map<string, number>();
  for (const t of turfsRes.data ?? []) {
    turfCountByOwner.set(t.owner_id, (turfCountByOwner.get(t.owner_id) ?? 0) + 1);
  }

  const searchLower = filters?.search?.trim().toLowerCase() ?? "";

  const mapped: AdminOwnerListItem[] = (ownersRes.data ?? []).map((row) => {
    const user = row.users as unknown as {
      id: string;
      email: string;
      full_name: string;
      phone: string | null;
      status: AccountStatus;
      suspended_reason: string | null;
    } | null;

    return {
      userId: row.user_id,
      email: user?.email ?? "",
      fullName: user?.full_name ?? "Owner",
      phone: user?.phone ?? null,
      accountStatus: user?.status ?? "active",
      suspendedReason: user?.suspended_reason ?? null,
      businessName: row.business_name,
      businessPhone: row.business_phone,
      businessAddress: row.business_address,
      city: row.city,
      tradeLicenseNumber: row.trade_license_number,
      nidNumber: row.nid_number,
      payoutBkashNumber: row.payout_bkash_number,
      payoutNagadNumber: row.payout_nagad_number,
      payoutBankDetails: formatBankDetailsText(row.payout_bank_details),
      verificationStatus: row.verification_status as
        | "pending"
        | "verified"
        | "rejected",
      verificationNotes: row.verification_notes,
      verifiedAt: row.verified_at,
      customCommissionRate:
        row.custom_commission_rate !== null
          ? Number(row.custom_commission_rate)
          : null,
      customCommissionEffectiveFrom: row.custom_commission_effective_from,
      turfCount: turfCountByOwner.get(row.user_id) ?? 0,
      createdAt: row.created_at,
    };
  });

  if (!searchLower) return mapped;

  return mapped.filter(
    (item) =>
      item.businessName.toLowerCase().includes(searchLower) ||
      item.fullName.toLowerCase().includes(searchLower) ||
      item.email.toLowerCase().includes(searchLower) ||
      item.city.toLowerCase().includes(searchLower),
  );
}

export async function verifyOwnerByAdmin(input: VerifyOwnerInput) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data: existing, error: fetchError } = await adminClient
    .from("owner_profiles")
    .select("user_id, business_name, verification_status")
    .eq("user_id", input.ownerId)
    .maybeSingle();

  if (fetchError) throw mapPostgresError(fetchError);
  if (!existing) throw new NotFoundError("Owner profile not found.");

  const nowIso = new Date().toISOString();
  const { error: updateError } = await adminClient
    .from("owner_profiles")
    .update({
      verification_status: input.decision,
      verified_by: admin.id,
      verified_at: nowIso,
      verification_notes: input.notes ?? null,
    })
    .eq("user_id", input.ownerId);

  if (updateError) throw mapPostgresError(updateError);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: `owner.verification_${input.decision}`,
    entityType: "owner_profiles",
    entityId: input.ownerId,
    beforeState: { verificationStatus: existing.verification_status },
    afterState: {
      verificationStatus: input.decision,
      businessName: existing.business_name,
    },
    reason: input.notes ?? `Admin marked owner ${input.decision}`,
  });

  return {
    ownerId: input.ownerId,
    verificationStatus: input.decision,
  };
}

export async function updateOwnerProfileByAdmin(input: UpdateOwnerProfileInput) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data: existing, error: fetchError } = await adminClient
    .from("owner_profiles")
    .select("user_id, business_name, custom_commission_rate, city")
    .eq("user_id", input.ownerId)
    .maybeSingle();

  if (fetchError) throw mapPostgresError(fetchError);
  if (!existing) throw new NotFoundError("Owner profile not found.");

  if (input.fullName) {
    const { error: userErr } = await adminClient
      .from("users")
      .update({ full_name: input.fullName, phone: input.businessPhone })
      .eq("id", input.ownerId);
    if (userErr) throw mapPostgresError(userErr);
  }

  const cleanBkash = input.payoutBkashNumber || null;
  const cleanNagad = input.payoutNagadNumber || null;
  const cleanBankDetails = input.payoutBankDetails
    ? { instructions: input.payoutBankDetails }
    : null;
  const cleanEffDate = input.customCommissionEffectiveFrom || null;

  if (input.customCommissionRate !== null && input.customCommissionRate !== undefined && !Number.isFinite(input.customCommissionRate)) {
    throw new ValidationError("Invalid custom commission rate.");
  }

  const { error: updateError } = await adminClient
    .from("owner_profiles")
    .update({
      business_name: input.businessName,
      business_phone: input.businessPhone,
      business_address: input.businessAddress ?? null,
      city: input.city,
      trade_license_number: input.tradeLicenseNumber ?? null,
      nid_number: input.nidNumber ?? null,
      payout_bkash_number: cleanBkash,
      payout_nagad_number: cleanNagad,
      payout_bank_details: cleanBankDetails,
      custom_commission_rate: input.customCommissionRate ?? null,
      custom_commission_effective_from: cleanEffDate,
    })
    .eq("user_id", input.ownerId);

  if (updateError) throw mapPostgresError(updateError);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "owner.profile_updated",
    entityType: "owner_profiles",
    entityId: input.ownerId,
    beforeState: {
      businessName: existing.business_name,
      city: existing.city,
      customCommissionRate: existing.custom_commission_rate,
    },
    afterState: {
      businessName: input.businessName,
      city: input.city,
      customCommissionRate: input.customCommissionRate ?? null,
    },
    reason: "Administrator updated owner profile details",
  });

  return { ownerId: input.ownerId, updated: true };
}
