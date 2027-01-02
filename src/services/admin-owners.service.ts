import "server-only";

import { createHash, randomUUID } from "crypto";

import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
  mapPostgresError,
} from "@/lib/errors";
import { sanitizePaymentEvidenceImage } from "@/lib/security/image-sanitizer";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  OwnerVerificationDocType,
  UpdateOwnerProfileInput,
  VerifyOwnerInput,
} from "@/lib/validators/admin";
import { recordAuditLog } from "@/services/audit.service";
import {
  requireRecentAdminAuth,
  requireRole,
} from "@/services/auth-context.service";
import type { AccountStatus } from "@/types/domain";

const MAX_VERIFICATION_DOC_BYTES = 5 * 1024 * 1024;
const SIGNED_DOC_URL_TTL_SECONDS = 120;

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

export function maskNidNumber(nid: string | null): string | null {
  if (!nid) return null;
  const clean = nid.trim();
  if (clean.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export interface OwnerVerificationDocumentItem {
  id: string;
  ownerId: string;
  documentType: OwnerVerificationDocType;
  mimeType: string;
  fileSizeBytes: number;
  reviewStatus: "pending" | "approved" | "rejected";
  reviewNotes: string | null;
  createdAt: string;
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
  nidMasked: string | null;
  hasNidOnFile: boolean;
  payoutBkashNumber: string | null;
  payoutNagadNumber: string | null;
  payoutBankDetails: string | null;
  verificationStatus: "pending" | "verified" | "rejected";
  verificationNotes: string | null;
  verifiedAt: string | null;
  nidVerified: boolean;
  phoneVerified: boolean;
  businessDocVerified: boolean;
  venuePhysicallyVerified: boolean;
  venueVerificationMethod: "site_visit" | "live_video" | "geo_tagged_docs" | null;
  payoutAccountVerified: boolean;
  agreementSigned: boolean;
  agreementVersion: string | null;
  agreementSignedAt: string | null;
  verificationDocuments: OwnerVerificationDocumentItem[];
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
      nid_verified,
      phone_verified,
      business_doc_verified,
      venue_physically_verified,
      venue_verification_method,
      payout_account_verified,
      agreement_signed,
      agreement_version,
      agreement_signed_at,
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

  const [ownersRes, turfsRes, docsRes] = await Promise.all([
    query,
    adminClient.from("turfs").select("owner_id"),
    adminClient
      .from("owner_verification_documents")
      .select(
        "id, owner_id, document_type, mime_type, file_size_bytes, review_status, review_notes, created_at",
      )
      .order("created_at", { ascending: false }),
  ]);

  if (ownersRes.error) throw mapPostgresError(ownersRes.error);
  if (turfsRes.error) throw mapPostgresError(turfsRes.error);
  if (docsRes.error) throw mapPostgresError(docsRes.error);

  const turfCountByOwner = new Map<string, number>();
  for (const t of turfsRes.data ?? []) {
    turfCountByOwner.set(t.owner_id, (turfCountByOwner.get(t.owner_id) ?? 0) + 1);
  }

  const docsByOwner = new Map<string, OwnerVerificationDocumentItem[]>();
  for (const doc of docsRes.data ?? []) {
    const list = docsByOwner.get(doc.owner_id) ?? [];
    list.push({
      id: doc.id,
      ownerId: doc.owner_id,
      documentType: doc.document_type as OwnerVerificationDocType,
      mimeType: doc.mime_type,
      fileSizeBytes: doc.file_size_bytes,
      reviewStatus: doc.review_status as "pending" | "approved" | "rejected",
      reviewNotes: doc.review_notes,
      createdAt: doc.created_at,
    });
    docsByOwner.set(doc.owner_id, list);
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
      nidMasked: maskNidNumber(row.nid_number),
      hasNidOnFile: Boolean(row.nid_number && row.nid_number.trim().length > 0),
      payoutBkashNumber: row.payout_bkash_number,
      payoutNagadNumber: row.payout_nagad_number,
      payoutBankDetails: formatBankDetailsText(row.payout_bank_details),
      verificationStatus: row.verification_status as
        | "pending"
        | "verified"
        | "rejected",
      verificationNotes: row.verification_notes,
      verifiedAt: row.verified_at,
      nidVerified: Boolean(row.nid_verified),
      phoneVerified: Boolean(row.phone_verified),
      businessDocVerified: Boolean(row.business_doc_verified),
      venuePhysicallyVerified: Boolean(row.venue_physically_verified),
      venueVerificationMethod:
        (row.venue_verification_method as AdminOwnerListItem["venueVerificationMethod"]) ??
        null,
      payoutAccountVerified: Boolean(row.payout_account_verified),
      agreementSigned: Boolean(row.agreement_signed),
      agreementVersion: row.agreement_version,
      agreementSignedAt: row.agreement_signed_at,
      verificationDocuments: docsByOwner.get(row.user_id) ?? [],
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
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const { data: existing, error: fetchError } = await adminClient
    .from("owner_profiles")
    .select(
      "user_id, business_name, verification_status, nid_verified, phone_verified, business_doc_verified, venue_physically_verified, payout_account_verified, agreement_signed",
    )
    .eq("user_id", input.ownerId)
    .maybeSingle();

  if (fetchError) throw mapPostgresError(fetchError);
  if (!existing) throw new NotFoundError("Owner profile not found.");

  const nowIso = new Date().toISOString();
  const nidVerified = input.nidVerified ?? existing.nid_verified;
  const phoneVerified = input.phoneVerified ?? existing.phone_verified;
  const businessDocVerified =
    input.businessDocVerified ?? existing.business_doc_verified;
  const venuePhysicallyVerified =
    input.venuePhysicallyVerified ?? existing.venue_physically_verified;
  const payoutAccountVerified =
    input.payoutAccountVerified ?? existing.payout_account_verified;
  const agreementSigned = input.agreementSigned ?? existing.agreement_signed;

  if (
    input.decision === "verified" &&
    !(
      nidVerified &&
      phoneVerified &&
      businessDocVerified &&
      venuePhysicallyVerified &&
      payoutAccountVerified &&
      agreementSigned
    )
  ) {
    throw new ValidationError(
      "All 6 owner KYC/KYB verification steps (NID, phone, business/ownership document, physical venue, payout account, and signed owner-platform agreement) must be checked before marking an owner verified.",
    );
  }

  const { error: updateError } = await adminClient
    .from("owner_profiles")
    .update({
      verification_status: input.decision,
      verified_by: admin.id,
      verified_at: nowIso,
      verification_notes: input.notes ?? null,
      nid_verified: nidVerified,
      nid_verified_at: nidVerified ? nowIso : null,
      phone_verified: phoneVerified,
      phone_verified_at: phoneVerified ? nowIso : null,
      business_doc_verified: businessDocVerified,
      business_doc_verified_at: businessDocVerified ? nowIso : null,
      venue_physically_verified: venuePhysicallyVerified,
      venue_verified_at: venuePhysicallyVerified ? nowIso : null,
      venue_verification_method:
        input.venueVerificationMethod ?? (venuePhysicallyVerified ? "site_visit" : null),
      payout_account_verified: payoutAccountVerified,
      payout_verified_at: payoutAccountVerified ? nowIso : null,
      agreement_signed: agreementSigned,
      agreement_version: agreementSigned
        ? (input.agreementVersion ?? "2026-v1")
        : null,
      agreement_signed_at: agreementSigned ? nowIso : null,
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
      kycChecklist: {
        nidVerified,
        phoneVerified,
        businessDocVerified,
        venuePhysicallyVerified,
        venueVerificationMethod: input.venueVerificationMethod ?? null,
        payoutAccountVerified,
        agreementSigned,
      },
    },
    reason: input.notes ?? `Admin marked owner ${input.decision} after KYC/KYB review`,
  });

  return {
    ownerId: input.ownerId,
    verificationStatus: input.decision,
  };
}

export async function uploadOwnerVerificationDocument(params: {
  ownerId: string;
  documentType: OwnerVerificationDocType;
  file: File;
}) {
  const actor = await requireRole(["admin", "owner"]);
  if (actor.role === "owner" && actor.id !== params.ownerId) {
    throw new ForbiddenError(
      "Owners can only upload verification documents for their own account.",
    );
  }

  if (params.file.size <= 0 || params.file.size > MAX_VERIFICATION_DOC_BYTES) {
    throw new ValidationError(
      "Verification document must be between 1 byte and 5 MB.",
    );
  }

  const rawBuffer = Buffer.from(await params.file.arrayBuffer());
  const isPdf =
    rawBuffer.length >= 5 && rawBuffer.subarray(0, 5).toString("ascii") === "%PDF-";

  let uploadBytes: Buffer;
  let mimeType: string;
  let extension: string;
  let sha256: string;

  if (isPdf) {
    uploadBytes = rawBuffer;
    mimeType = "application/pdf";
    extension = "pdf";
    sha256 = createHash("sha256").update(rawBuffer).digest("hex");
  } else {
    const sanitized = sanitizePaymentEvidenceImage(rawBuffer);
    uploadBytes = sanitized.buffer;
    mimeType = sanitized.mimeType;
    extension = sanitized.extension;
    sha256 = sanitized.sha256;
  }

  const adminClient = createSupabaseAdminClient();
  const storagePath = `${params.ownerId}/${params.documentType}-${randomUUID()}.${extension}`;

  const { error: uploadError } = await adminClient.storage
    .from("owner-verification-docs")
    .upload(storagePath, uploadBytes, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw new ValidationError(
      `Verification document upload failed: ${uploadError.message}`,
    );
  }

  const { data: docRow, error: insertError } = await adminClient
    .from("owner_verification_documents")
    .insert({
      owner_id: params.ownerId,
      document_type: params.documentType,
      storage_path: storagePath,
      file_sha256: sha256,
      mime_type: mimeType,
      file_size_bytes: uploadBytes.length,
      review_status: actor.role === "admin" ? "approved" : "pending",
      uploaded_by: actor.id,
      reviewed_by: actor.role === "admin" ? actor.id : null,
      reviewed_at: actor.role === "admin" ? new Date().toISOString() : null,
    })
    .select("id, document_type, review_status")
    .single();

  if (insertError) {
    await adminClient.storage
      .from("owner-verification-docs")
      .remove([storagePath])
      .catch(() => {});
    throw mapPostgresError(insertError);
  }

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: "owner.kyc_document_uploaded",
    entityType: "owner_verification_documents",
    entityId: docRow.id,
    afterState: {
      ownerId: params.ownerId,
      documentType: params.documentType,
      mimeType,
      fileSizeBytes: uploadBytes.length,
    },
    reason: `Uploaded private KYC/KYB document (${params.documentType})`,
  });

  return {
    documentId: docRow.id,
    documentType: docRow.document_type,
    reviewStatus: docRow.review_status,
  };
}

export async function getOwnerVerificationDocumentSignedUrl(documentId: string) {
  const actor = await requireRole(["admin", "owner"]);
  const adminClient = createSupabaseAdminClient();

  const { data: doc, error } = await adminClient
    .from("owner_verification_documents")
    .select("id, owner_id, document_type, storage_path")
    .eq("id", documentId)
    .maybeSingle();

  if (error) throw mapPostgresError(error);
  if (!doc) throw new NotFoundError("Verification document not found.");

  if (actor.role !== "admin" && doc.owner_id !== actor.id) {
    throw new ForbiddenError(
      "You do not have permission to access this private verification document.",
    );
  }

  if (!doc.storage_path.startsWith(`${doc.owner_id}/`)) {
    throw new ForbiddenError("Verification document path integrity check failed.");
  }

  const { data: signed, error: signErr } = await adminClient.storage
    .from("owner-verification-docs")
    .createSignedUrl(doc.storage_path, SIGNED_DOC_URL_TTL_SECONDS);

  if (signErr || !signed?.signedUrl) {
    throw new ValidationError("Unable to generate temporary document link.");
  }

  await recordAuditLog({
    actorId: actor.id,
    actorRole: actor.role,
    action: "owner.kyc_document_accessed",
    entityType: "owner_verification_documents",
    entityId: doc.id,
    afterState: {
      ownerId: doc.owner_id,
      documentType: doc.document_type,
      expiresInSeconds: SIGNED_DOC_URL_TTL_SECONDS,
    },
    reason: "Authorized private KYC/KYB document view via short-lived signed URL",
  });

  return {
    signedUrl: signed.signedUrl,
    expiresInSeconds: SIGNED_DOC_URL_TTL_SECONDS,
  };
}

export async function recordOwnerAgreementAcceptance(params: {
  agreementVersion: string;
  clientIp: string;
}) {
  const owner = await requireRole(["owner"]);
  const adminClient = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const { error } = await adminClient
    .from("owner_profiles")
    .update({
      agreement_signed: true,
      agreement_version: params.agreementVersion,
      agreement_signed_at: nowIso,
      agreement_signed_ip: params.clientIp,
      agreement_accepted_by: owner.id,
    })
    .eq("user_id", owner.id);

  if (error) throw mapPostgresError(error);

  await recordAuditLog({
    actorId: owner.id,
    actorRole: owner.role,
    action: "owner.agreement_signed",
    entityType: "owner_profiles",
    entityId: owner.id,
    afterState: {
      agreementVersion: params.agreementVersion,
      signedAt: nowIso,
    },
    reason: `Owner digitally signed Owner Platform & Commission Agreement (${params.agreementVersion})`,
  });

  return {
    ownerId: owner.id,
    agreementVersion: params.agreementVersion,
    signedAt: nowIso,
  };
}

export async function updateOwnerProfileByAdmin(input: UpdateOwnerProfileInput) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data: existing, error: fetchError } = await adminClient
    .from("owner_profiles")
    .select(
      "user_id, business_name, business_address, custom_commission_rate, custom_commission_effective_from, city, nid_number",
    )
    .eq("user_id", input.ownerId)
    .maybeSingle();

  if (fetchError) throw mapPostgresError(fetchError);
  if (!existing) throw new NotFoundError("Owner profile not found.");

  const nextCommissionRate = input.customCommissionRate ?? null;
  const existingRate =
    existing.custom_commission_rate !== null
      ? Number(existing.custom_commission_rate)
      : null;
  const commissionChanged = nextCommissionRate !== existingRate;

  if (commissionChanged) {
    await requireRecentAdminAuth();
  }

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
  const cleanEffDate =
    input.customCommissionEffectiveFrom ||
    (commissionChanged && nextCommissionRate !== null
      ? new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Dhaka",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date())
      : existing.custom_commission_effective_from);

  if (
    input.customCommissionRate !== null &&
    input.customCommissionRate !== undefined &&
    !Number.isFinite(input.customCommissionRate)
  ) {
    throw new ValidationError("Invalid custom commission rate.");
  }

  // Only overwrite stored NID if admin explicitly supplied a new unmasked value
  const nextNid =
    input.nidNumber && !input.nidNumber.includes("*")
      ? input.nidNumber
      : existing.nid_number;

  const { error: updateError } = await adminClient
    .from("owner_profiles")
    .update({
      business_name: input.businessName,
      business_phone: input.businessPhone,
      business_address:
        input.businessAddress !== undefined
          ? input.businessAddress
          : existing.business_address,
      city: input.city,
      trade_license_number: input.tradeLicenseNumber ?? null,
      nid_number: nextNid,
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
