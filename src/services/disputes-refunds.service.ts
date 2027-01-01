import "server-only";

import { NotFoundError, mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AdminDecideRefundInput,
  AdminResolveDisputeInput,
  OpenDisputeInput,
  OwnerRespondDisputeInput,
  SubmitRefundRequestInput,
} from "@/lib/validators/experience";
import { recordAuditLog } from "@/services/audit.service";
import { requireAuth, requireRole } from "@/services/auth-context.service";

export interface RefundRequestItem {
  id: string;
  bookingId: string;
  bookingReference: string;
  turfName: string;
  customerName: string;
  amountBdt: number;
  reason: string;
  status: "pending" | "approved" | "rejected" | "processed";
  resolutionNotes: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface DisputeItem {
  id: string;
  bookingId: string;
  bookingReference: string;
  turfName: string;
  customerName: string;
  category: string;
  subject: string;
  description: string;
  ownerResponse: string | null;
  status: "open" | "under_review" | "resolved" | "closed";
  resolution: string | null;
  internalNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export async function listScopedRefundRequests(): Promise<RefundRequestItem[]> {
  const user = await requireAuth();
  const client =
    user.role === "admin"
      ? createSupabaseAdminClient()
      : await createSupabaseServerClient();

  const { data, error } = await client
    .from("refund_requests")
    .select(
      `
      id, booking_id, amount_bdt, reason, status, resolution_notes, reviewed_at, created_at,
      booking:bookings!refund_requests_booking_id_fkey (
        booking_reference,
        turf:turfs!bookings_turf_id_fkey ( name )
      ),
      customer:users!refund_requests_customer_id_fkey ( full_name )
    `,
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw mapPostgresError(error);

  return (data ?? []).map((row) => {
    const bk = row.booking as unknown as {
      booking_reference: string;
      turf: { name: string } | null;
    } | null;
    const cust = row.customer as unknown as { full_name: string } | null;

    return {
      id: row.id,
      bookingId: row.booking_id,
      bookingReference: bk?.booking_reference ?? "Booking",
      turfName: bk?.turf?.name ?? "Turf",
      customerName: cust?.full_name ?? "Customer",
      amountBdt: Number(row.amount_bdt),
      reason: row.reason,
      status: row.status as RefundRequestItem["status"],
      resolutionNotes: row.resolution_notes,
      reviewedAt: row.reviewed_at,
      createdAt: row.created_at,
    };
  });
}

export async function listScopedDisputes(): Promise<DisputeItem[]> {
  const user = await requireAuth();
  const client =
    user.role === "admin"
      ? createSupabaseAdminClient()
      : await createSupabaseServerClient();

  const { data, error } = await client
    .from("disputes")
    .select(
      `
      id, booking_id, category, subject, description, owner_response, status, resolution,
      internal_notes, resolved_at, created_at,
      booking:bookings!disputes_booking_id_fkey (
        booking_reference,
        turf:turfs!bookings_turf_id_fkey ( name )
      ),
      raiser:users!disputes_raised_by_fkey ( full_name )
    `,
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw mapPostgresError(error);

  return (data ?? []).map((row) => {
    const bk = row.booking as unknown as {
      booking_reference: string;
      turf: { name: string } | null;
    } | null;
    const raiser = row.raiser as unknown as { full_name: string } | null;

    return {
      id: row.id,
      bookingId: row.booking_id,
      bookingReference: bk?.booking_reference ?? "Booking",
      turfName: bk?.turf?.name ?? "Turf",
      customerName: raiser?.full_name ?? "Customer",
      category: row.category ?? "general",
      subject: row.subject,
      description: row.description,
      ownerResponse: row.owner_response,
      status: row.status as DisputeItem["status"],
      resolution: row.resolution,
      // Never expose admin internal notes to non-admin roles
      internalNotes: user.role === "admin" ? row.internal_notes : null,
      resolvedAt: row.resolved_at,
      createdAt: row.created_at,
    };
  });
}

export async function submitRefundRequestAsCustomer(
  input: SubmitRefundRequestInput,
) {
  const customer = await requireRole(["customer", "admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_submit_refund_request",
    {
      p_customer_id: customer.id,
      p_booking_id: input.bookingId,
      p_amount_bdt: Number(input.amountBdt),
      p_reason: input.reason,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Unable to create refund request.");

  return {
    refundRequestId: row.refund_request_id,
    status: row.status,
  };
}

export async function decideRefundRequestAsAdmin(
  input: AdminDecideRefundInput,
) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_admin_decide_refund_request",
    {
      p_admin_id: admin.id,
      p_refund_request_id: input.refundRequestId,
      p_decision: input.decision,
      p_resolution_notes: input.resolutionNotes,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Refund request not found.");

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: `refund.${input.decision}`,
    entityType: "refund_requests",
    entityId: input.refundRequestId,
    afterState: { status: input.decision },
    reason: input.resolutionNotes,
  });

  return {
    refundRequestId: row.refund_request_id,
    status: row.status,
  };
}

export async function openDisputeAsCustomer(input: OpenDisputeInput) {
  const customer = await requireRole(["customer", "admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc("engine_open_dispute", {
    p_customer_id: customer.id,
    p_booking_id: input.bookingId,
    p_subject: input.subject,
    p_description: input.description,
    p_category: input.category ?? "general",
  });

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Unable to open dispute.");

  return {
    disputeId: row.dispute_id,
    status: row.status,
  };
}

export async function respondToDisputeAsOwner(input: OwnerRespondDisputeInput) {
  const owner = await requireRole(["owner"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_owner_respond_dispute",
    {
      p_owner_id: owner.id,
      p_dispute_id: input.disputeId,
      p_owner_response: input.ownerResponse,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Dispute not found.");

  return {
    disputeId: row.dispute_id,
    status: row.status,
  };
}

export async function resolveDisputeAsAdmin(input: AdminResolveDisputeInput) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_admin_resolve_dispute",
    {
      p_admin_id: admin.id,
      p_dispute_id: input.disputeId,
      p_status: input.status,
      p_resolution: input.resolution ?? undefined,
      p_internal_notes: input.internalNotes ?? undefined,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Dispute not found.");

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: `dispute.${input.status}`,
    entityType: "disputes",
    entityId: input.disputeId,
    afterState: { status: input.status },
    reason: input.resolution ?? `Marked dispute ${input.status}`,
  });

  return {
    disputeId: row.dispute_id,
    status: row.status,
  };
}
