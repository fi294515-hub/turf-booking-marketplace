import "server-only";

import { createHash, randomUUID } from "crypto";

import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
  mapPostgresError,
} from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ALLOWED_TURF_IMAGE_MIME_TYPES,
  MAX_TURF_IMAGE_BYTES,
} from "@/lib/validators/owner";
import type {
  ReconcilePaymentInput,
  SubmitPaymentInput,
  VerifyPaymentInput,
} from "@/lib/validators/payment";
import { recordAuditLog } from "@/services/audit.service";
import {
  requireRecentAdminAuth,
  requireRole,
} from "@/services/auth-context.service";
import { runBookingExpirationSweep } from "@/services/booking.service";
import { notifyUserExternally } from "@/services/notification.service";
import type {
  BookingStatus,
  PaymentMethod,
  PaymentStatus,
} from "@/types/domain";

export interface PaymentHistoryEntry {
  id: string;
  action: string;
  fromStatus: PaymentStatus | null;
  toStatus: PaymentStatus;
  notes: string | null;
  createdAt: string;
}

export interface PaymentFraudFlag {
  code: string;
  severity: "medium" | "high" | string;
  message: string;
  matched_payment_ids?: string[];
}

export interface PaymentRecordItem {
  id: string;
  bookingId: string;
  bookingReference: string;
  turfName: string;
  turfArea: string;
  customerId: string;
  customerName: string;
  ownerId: string;
  ownerName: string;
  paymentMethod: PaymentMethod;
  amountBdt: number;
  transactionReference: string | null;
  paidAt: string | null;
  hasEvidence: boolean;
  status: PaymentStatus;
  rejectionReason: string | null;
  verifiedAt: string | null;
  fraudRiskLevel: "none" | "medium" | "high";
  fraudFlags: PaymentFraudFlag[];
  reconciliationStatus: "pending" | "matched" | "discrepancy" | "waived";
  reconciledAt: string | null;
  reconciliationNotes: string | null;
  createdAt: string;
  verificationHistory: PaymentHistoryEntry[];
}

function detectImageMimeFromBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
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
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function submitDirectCustomerPayment(params: {
  input: SubmitPaymentInput;
  evidenceFile?: File | null;
}) {
  const customer = await requireRole(["customer"]);
  const adminClient = createSupabaseAdminClient();

  // Commit any overdue payment deadlines in their own transaction before checking/uploading
  await runBookingExpirationSweep().catch(() => {});

  let evidencePath: string | null = null;
  let evidenceSha256: string | null = null;

  if (params.evidenceFile && params.evidenceFile.size > 0) {
    if (!ALLOWED_TURF_IMAGE_MIME_TYPES.has(params.evidenceFile.type)) {
      throw new ValidationError(
        "Unsupported evidence format. Upload JPEG, PNG, or WebP images only.",
      );
    }
    if (params.evidenceFile.size > MAX_TURF_IMAGE_BYTES) {
      throw new ValidationError("Payment evidence image must be 5 MB or less.");
    }

    const buffer = Buffer.from(await params.evidenceFile.arrayBuffer());
    const detectedMime = detectImageMimeFromBytes(buffer);
    if (!detectedMime || !ALLOWED_TURF_IMAGE_MIME_TYPES.has(detectedMime)) {
      throw new ValidationError(
        "Uploaded file does not match a valid JPEG, PNG, or WebP image.",
      );
    }

    evidenceSha256 = createHash("sha256").update(buffer).digest("hex");

    // Verify booking ownership before storing private evidence file
    const { data: bk, error: bkErr } = await adminClient
      .from("bookings")
      .select("id, customer_id")
      .eq("id", params.input.bookingId)
      .maybeSingle();

    if (bkErr) throw mapPostgresError(bkErr);
    if (!bk) throw new NotFoundError("Booking not found.");
    if (bk.customer_id !== customer.id) {
      throw new ForbiddenError(
        "You can only upload payment evidence for your own booking.",
      );
    }

    const ext =
      detectedMime === "image/png"
        ? "png"
        : detectedMime === "image/webp"
          ? "webp"
          : "jpg";
    evidencePath = `${params.input.bookingId}/${randomUUID()}.${ext}`;

    const { error: uploadErr } = await adminClient.storage
      .from("payment-evidence")
      .upload(evidencePath, buffer, {
        contentType: detectedMime,
        upsert: false,
      });

    if (uploadErr) {
      throw new ValidationError(
        `Failed to store payment evidence: ${uploadErr.message}`,
      );
    }
  }

  const { data, error } = await adminClient.rpc(
    "engine_submit_customer_payment",
    {
      p_customer_id: customer.id,
      p_booking_id: params.input.bookingId,
      p_payment_method: params.input.paymentMethod,
      p_amount_bdt: Number(params.input.amountBdt),
      p_transaction_reference: params.input.transactionReference ?? undefined,
      p_paid_at: params.input.paidAt ?? undefined,
      p_evidence_storage_path: evidencePath ?? undefined,
      p_evidence_sha256: evidenceSha256 ?? undefined,
    },
  );

  if (error) {
    if (evidencePath) {
      await adminClient.storage
        .from("payment-evidence")
        .remove([evidencePath])
        .catch(() => {});
    }
    throw mapPostgresError(error);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Payment submission returned no record.");

  // Fan out optional external notification to turf owner (non-blocking)
  void adminClient
    .from("bookings")
    .select("owner_id, booking_reference")
    .eq("id", row.booking_id)
    .maybeSingle()
    .then(({ data: bk }) => {
      if (bk?.owner_id) {
        return notifyUserExternally({
          userId: bk.owner_id,
          subject: `Payment Submitted for ${bk.booking_reference}`,
          body: `A customer submitted ${params.input.paymentMethod} payment (৳${params.input.amountBdt}) for ${bk.booking_reference}. Verify receipt in your Owner Portal.`,
        });
      }
    });

  return {
    paymentId: row.payment_id,
    bookingId: row.booking_id,
    bookingStatus: row.booking_status as BookingStatus,
    paymentStatus: row.payment_status as PaymentStatus,
  };
}

export async function verifyDirectCustomerPayment(input: VerifyPaymentInput) {
  const actor = await requireRole(["owner", "admin"]);
  const adminClient = createSupabaseAdminClient();

  await runBookingExpirationSweep().catch(() => {});

  const { data, error } = await adminClient.rpc("engine_owner_verify_payment", {
    p_actor_id: actor.id,
    p_actor_role: actor.role,
    p_payment_id: input.paymentId,
    p_action: input.action,
    p_notes: input.notes ?? undefined,
  });

  if (error) {
    // If verification rejected an overdue payment before cron ran, immediately persist the expiration sweep
    if (error.message?.toLowerCase().includes("expired before verification")) {
      await runBookingExpirationSweep().catch(() => {});
    }
    throw mapPostgresError(error);
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Payment record not found.");

  // Fan out optional external notification to customer (non-blocking)
  void adminClient
    .from("bookings")
    .select("customer_id, booking_reference")
    .eq("id", row.booking_id)
    .maybeSingle()
    .then(({ data: bk }) => {
      if (bk?.customer_id) {
        return notifyUserExternally({
          userId: bk.customer_id,
          subject: `Payment Update for ${bk.booking_reference}`,
          body: `Your payment status for ${bk.booking_reference} is now ${row.payment_status} (booking: ${row.booking_status}).`,
        });
      }
    });

  if (actor.role === "admin") {
    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: `payment.${input.action}`,
      entityType: "customer_payments",
      entityId: input.paymentId,
      afterState: {
        bookingStatus: row.booking_status,
        paymentStatus: row.payment_status,
      },
      reason: input.notes ?? `Admin executed payment ${input.action}`,
    });
  }

  return {
    paymentId: row.payment_id,
    bookingId: row.booking_id,
    bookingStatus: row.booking_status as BookingStatus,
    paymentStatus: row.payment_status as PaymentStatus,
    commissionRateSnapshot:
      row.commission_rate_snapshot !== null
        ? Number(row.commission_rate_snapshot)
        : null,
    commissionAmountBdt:
      row.commission_amount_bdt !== null
        ? Number(row.commission_amount_bdt)
        : null,
  };
}

/**
 * Authorized Admin-Only Late-Payment Recovery:
 * Requires verified admin MFA + recent step-up auth (<= 15m) + written justification.
 * Atomically verifies no other reservation or blocked period has claimed the slot.
 */
export async function recoverLatePaymentAsAdmin(params: {
  paymentId: string;
  reason: string;
}) {
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_admin_recover_late_payment",
    {
      p_admin_id: admin.id,
      p_payment_id: params.paymentId,
      p_reason: params.reason,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Payment record not found.");

  return {
    paymentId: row.payment_id,
    bookingId: row.booking_id,
    bookingStatus: row.booking_status as BookingStatus,
    paymentStatus: row.payment_status as PaymentStatus,
    commissionRateSnapshot: Number(row.commission_rate_snapshot),
    commissionAmountBdt: Number(row.commission_amount_bdt),
  };
}

/**
 * Manual Financial Reconciliation (Admin-only, requires MFA + recent step-up auth).
 */
export async function reconcilePaymentAsAdmin(input: ReconcilePaymentInput) {
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_admin_reconcile_payment",
    {
      p_admin_id: admin.id,
      p_payment_id: input.paymentId,
      p_reconciliation_status: input.status,
      p_notes: input.notes,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Payment record not found.");

  return {
    paymentId: row.payment_id,
    reconciliationStatus: row.reconciliation_status,
    reconciledAt: row.reconciled_at,
  };
}

/**
 * Generates a 5-minute signed URL for private payment evidence strictly for
 * the payment's customer, owner, or an administrator.
 */
export async function getPaymentEvidenceSignedUrl(paymentId: string): Promise<{
  signedUrl: string;
  expiresInSeconds: number;
}> {
  const actor = await requireRole(["customer", "owner", "admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data: payment, error } = await adminClient
    .from("customer_payments")
    .select("id, customer_id, owner_id, evidence_storage_path")
    .eq("id", paymentId)
    .maybeSingle();

  if (error) throw mapPostgresError(error);
  if (!payment || !payment.evidence_storage_path) {
    throw new NotFoundError("Payment evidence image not found.");
  }

  const allowed =
    actor.role === "admin" ||
    payment.customer_id === actor.id ||
    payment.owner_id === actor.id;

  if (!allowed) {
    throw new ForbiddenError(
      "You do not have permission to view this payment evidence.",
    );
  }

  const expiresInSeconds = 300;
  const { data: signed, error: signErr } = await adminClient.storage
    .from("payment-evidence")
    .createSignedUrl(payment.evidence_storage_path, expiresInSeconds);

  if (signErr || !signed?.signedUrl) {
    throw new ValidationError("Unable to generate signed evidence URL.");
  }

  return {
    signedUrl: signed.signedUrl,
    expiresInSeconds,
  };
}

interface RawPaymentRow {
  id: string;
  booking_id: string;
  customer_id: string;
  owner_id: string;
  payment_method: PaymentMethod;
  amount_bdt: number;
  transaction_reference: string | null;
  paid_at: string | null;
  evidence_storage_path: string | null;
  status: PaymentStatus;
  rejection_reason: string | null;
  verified_at: string | null;
  fraud_risk_level: "none" | "medium" | "high" | null;
  fraud_flags: PaymentFraudFlag[] | null;
  reconciliation_status: "pending" | "matched" | "discrepancy" | "waived" | null;
  reconciled_at: string | null;
  reconciliation_notes: string | null;
  created_at: string;
  booking: {
    booking_reference: string;
    turf: { name: string; area: string } | null;
  } | null;
  customer: { full_name: string } | null;
  owner: { full_name: string } | null;
  payment_verification_history: {
    id: string;
    action: string;
    from_status: PaymentStatus | null;
    to_status: PaymentStatus;
    notes: string | null;
    created_at: string;
  }[];
}

function mapPaymentRow(row: RawPaymentRow): PaymentRecordItem {
  return {
    id: row.id,
    bookingId: row.booking_id,
    bookingReference: row.booking?.booking_reference ?? "—",
    turfName: row.booking?.turf?.name ?? "Turf",
    turfArea: row.booking?.turf?.area ?? "",
    customerId: row.customer_id,
    customerName: row.customer?.full_name ?? "Customer",
    ownerId: row.owner_id,
    ownerName: row.owner?.full_name ?? "Owner",
    paymentMethod: row.payment_method,
    amountBdt: Number(row.amount_bdt),
    transactionReference: row.transaction_reference,
    paidAt: row.paid_at,
    hasEvidence: Boolean(row.evidence_storage_path),
    status: row.status,
    rejectionReason: row.rejection_reason,
    verifiedAt: row.verified_at,
    fraudRiskLevel: row.fraud_risk_level ?? "none",
    fraudFlags: Array.isArray(row.fraud_flags) ? row.fraud_flags : [],
    reconciliationStatus: row.reconciliation_status ?? "pending",
    reconciledAt: row.reconciled_at ?? null,
    reconciliationNotes: row.reconciliation_notes ?? null,
    createdAt: row.created_at,
    verificationHistory: [...(row.payment_verification_history ?? [])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((h) => ({
        id: h.id,
        action: h.action,
        fromStatus: h.from_status,
        toStatus: h.to_status,
        notes: h.notes,
        createdAt: h.created_at,
      })),
  };
}

const PAYMENT_DETAIL_SELECT = `
  id,
  booking_id,
  customer_id,
  owner_id,
  payment_method,
  amount_bdt,
  transaction_reference,
  paid_at,
  evidence_storage_path,
  status,
  rejection_reason,
  verified_at,
  fraud_risk_level,
  fraud_flags,
  reconciliation_status,
  reconciled_at,
  reconciliation_notes,
  created_at,
  booking:bookings!customer_payments_booking_id_fkey (
    booking_reference,
    turf:turfs!bookings_turf_id_fkey (
      name,
      area
    )
  ),
  customer:users!customer_payments_customer_id_fkey (
    full_name
  ),
  owner:users!customer_payments_owner_id_fkey (
    full_name
  ),
  payment_verification_history (
    id,
    action,
    from_status,
    to_status,
    notes,
    created_at
  )
`;

export async function listScopedPayments(): Promise<PaymentRecordItem[]> {
  const actor = await requireRole(["customer", "owner", "admin"]);

  // Fail closed when SUPABASE_SERVICE_ROLE_KEY is missing — never silently fall back to
  // an incomplete query without customer/owner identities or signed evidence access.
  const adminClient = createSupabaseAdminClient();
  let query = adminClient
    .from("customer_payments")
    .select(PAYMENT_DETAIL_SELECT)
    .order("created_at", { ascending: false })
    .limit(150);

  if (actor.role === "customer") {
    query = query.eq("customer_id", actor.id);
  } else if (actor.role === "owner") {
    query = query.eq("owner_id", actor.id);
  }

  const { data, error } = await query;
  if (error) throw mapPostgresError(error);
  return ((data ?? []) as unknown as RawPaymentRow[]).map(mapPaymentRow);
}
