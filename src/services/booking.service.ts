import "server-only";

import {
  BOOKING_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@/lib/config/constants";
import { NotFoundError, mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  CompleteBookingInput,
  CreateBookingInput,
  CustomerCancelBookingInput,
  DecideCancellationInput,
  OwnerRespondBookingInput,
} from "@/lib/validators/booking";
import { recordAuditLog } from "@/services/audit.service";
import { requireRole } from "@/services/auth-context.service";
import { notifyUserExternally } from "@/services/notification.service";
import type { BookingStatus, PaymentStatus } from "@/types/domain";

export interface BookingHistoryEntry {
  id: string;
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  reason: string | null;
  createdAt: string;
}

export interface PendingCancellationInfo {
  id: string;
  reason: string;
  status: string;
  createdAt: string;
}

export interface BookingListItem {
  id: string;
  bookingReference: string;
  turfId: string;
  turfName: string;
  turfSlug: string;
  turfArea: string;
  turfCity: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  ownerId: string;
  ownerName: string;
  ownerPhone: string | null;
  ownerBkash: string | null;
  ownerNagad: string | null;
  ownerBankDetails: string | null;
  sessionDate: string;
  slotStart: string;
  slotEnd: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  priceSnapshotBdt: number;
  ownerResponseDeadlineAt: string | null;
  paymentDeadlineAt: string | null;
  customerNotes: string | null;
  rejectionReason: string | null;
  createdAt: string;
  pendingCancellation: PendingCancellationInfo | null;
  statusHistory: BookingHistoryEntry[];
}

export async function runBookingExpirationSweep(): Promise<{
  expiredCount: number;
}> {
  const adminClient = createSupabaseAdminClient();
  const { data, error } = await adminClient.rpc("engine_expire_overdue_bookings");
  if (error) throw mapPostgresError(error);
  return { expiredCount: Number(data ?? 0) };
}

export async function createCustomerBookingRequest(input: CreateBookingInput) {
  const customer = await requireRole(["customer"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc("engine_create_booking_request", {
    p_customer_id: customer.id,
    p_turf_id: input.turfId,
    p_session_date: input.sessionDate,
    p_slot_start: input.slotStart,
    p_slot_end: input.slotEnd,
    p_idempotency_key: input.idempotencyKey,
    p_customer_notes: input.customerNotes ?? undefined,
  });

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new NotFoundError("Booking creation returned no record.");
  }

  return {
    bookingId: row.booking_id,
    bookingReference: row.booking_reference,
    status: row.status as BookingStatus,
    priceSnapshotBdt: Number(row.price_snapshot_bdt),
    ownerResponseDeadlineAt: row.owner_response_deadline_at,
    wasIdempotentReplay: Boolean(row.was_idempotent_replay),
  };
}

export async function ownerRespondToBooking(input: OwnerRespondBookingInput) {
  const owner = await requireRole(["owner"]);
  const adminClient = createSupabaseAdminClient();

  // Commit any overdue hold expirations in their own statement before evaluating owner response
  await runBookingExpirationSweep().catch(() => {});

  const { data, error } = await adminClient.rpc("engine_owner_respond_booking", {
    p_owner_id: owner.id,
    p_booking_id: input.bookingId,
    p_decision: input.decision,
    p_reason: input.reason ?? undefined,
  });

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Booking not found.");

  return {
    bookingId: row.booking_id,
    bookingReference: row.booking_reference,
    status: row.status as BookingStatus,
    paymentDeadlineAt: row.payment_deadline_at,
  };
}

export async function customerCancelBooking(input: CustomerCancelBookingInput) {
  const customer = await requireRole(["customer"]);
  const adminClient = createSupabaseAdminClient();

  await runBookingExpirationSweep().catch(() => {});

  const { data, error } = await adminClient.rpc(
    "engine_customer_cancel_booking",
    {
      p_customer_id: customer.id,
      p_booking_id: input.bookingId,
      p_reason: input.reason,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Booking not found.");

  return {
    bookingId: row.booking_id,
    bookingReference: row.booking_reference,
    status: row.status as BookingStatus,
    cancellationRequestId: row.cancellation_request_id,
  };
}

export async function decideCancellationRequest(input: DecideCancellationInput) {
  const actor = await requireRole(["owner", "admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc("engine_decide_cancellation", {
    p_actor_id: actor.id,
    p_actor_role: actor.role,
    p_cancellation_request_id: input.cancellationRequestId,
    p_decision: input.decision,
    p_notes: input.notes ?? undefined,
  });

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Cancellation request not found.");

  if (actor.role === "admin") {
    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: `cancellation.${input.decision}`,
      entityType: "cancellation_requests",
      entityId: input.cancellationRequestId,
      afterState: { bookingStatus: row.booking_status },
      reason: input.notes ?? `Admin ${input.decision}d cancellation request`,
    });
  }

  return {
    bookingId: row.booking_id,
    bookingStatus: row.booking_status as BookingStatus,
    cancellationStatus: row.cancellation_status,
  };
}

export async function markBookingCompleted(input: CompleteBookingInput) {
  const actor = await requireRole(["owner", "admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc("engine_mark_booking_completed", {
    p_actor_id: actor.id,
    p_actor_role: actor.role,
    p_booking_id: input.bookingId,
  });

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Booking not found.");

  return {
    bookingId: row.booking_id,
    status: row.status as BookingStatus,
  };
}

export async function markBookingNoShow(input: {
  bookingId: string;
  reason?: string;
}) {
  const actor = await requireRole(["owner", "admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc("engine_mark_booking_no_show", {
    p_actor_id: actor.id,
    p_actor_role: actor.role,
    p_booking_id: input.bookingId,
    p_reason: input.reason ?? undefined,
  });

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Booking not found.");

  if (actor.role === "admin") {
    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: "booking.no_show",
      entityType: "bookings",
      entityId: input.bookingId,
      afterState: { status: row.status },
      reason: input.reason ?? "Admin marked confirmed booking as no-show",
    });
  }

  void notifyUserExternally({
    userId: row.customer_id,
    subject: `Booking ${row.booking_reference} Marked No-Show`,
    body: `Your booking ${row.booking_reference} was marked as no-show. Contact TurfBD support if you believe this was recorded in error.`,
  });

  return {
    bookingId: row.booking_id,
    bookingReference: row.booking_reference,
    status: row.status as BookingStatus,
  };
}

interface RawBookingRow {
  id: string;
  booking_reference: string;
  turf_id: string;
  customer_id: string;
  owner_id: string;
  session_date: string;
  slot_start: string;
  slot_end: string;
  status: BookingStatus;
  payment_status: PaymentStatus;
  price_snapshot_bdt: number;
  owner_response_deadline_at: string | null;
  payment_deadline_at: string | null;
  customer_notes: string | null;
  rejection_reason: string | null;
  created_at: string;
  turf: { name: string; slug: string; area: string; city: string } | null;
  customer: { full_name: string; email: string; phone: string | null } | null;
  owner: {
    full_name: string;
    phone: string | null;
    owner_profiles:
      | {
          payout_bkash_number: string | null;
          payout_nagad_number: string | null;
          payout_bank_details: unknown;
          business_phone: string;
        }
      | {
          payout_bkash_number: string | null;
          payout_nagad_number: string | null;
          payout_bank_details: unknown;
          business_phone: string;
        }[]
      | null;
  } | null;
  cancellation_requests: {
    id: string;
    reason: string;
    status: string;
    created_at: string;
  }[];
  booking_status_history: {
    id: string;
    from_status: BookingStatus | null;
    to_status: BookingStatus;
    reason: string | null;
    created_at: string;
  }[];
}

function formatOwnerBankDetails(raw: unknown): string | null {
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

function mapBookingRow(row: RawBookingRow): BookingListItem {
  const pendingCancel =
    (row.cancellation_requests ?? []).find((c) => c.status === "pending") ?? null;
  const rawOwnerProfile = row.owner?.owner_profiles;
  const ownerProfile = Array.isArray(rawOwnerProfile)
    ? (rawOwnerProfile[0] ?? null)
    : (rawOwnerProfile ?? null);

  return {
    id: row.id,
    bookingReference: row.booking_reference,
    turfId: row.turf_id,
    turfName: row.turf?.name ?? "Turf",
    turfSlug: row.turf?.slug ?? "",
    turfArea: row.turf?.area ?? "",
    turfCity: row.turf?.city ?? "",
    customerId: row.customer_id,
    customerName: row.customer?.full_name ?? "Customer",
    customerEmail: row.customer?.email ?? "",
    customerPhone: row.customer?.phone ?? null,
    ownerId: row.owner_id,
    ownerName: row.owner?.full_name ?? "Turf Owner",
    ownerPhone: ownerProfile?.business_phone ?? row.owner?.phone ?? null,
    ownerBkash: ownerProfile?.payout_bkash_number ?? null,
    ownerNagad: ownerProfile?.payout_nagad_number ?? null,
    ownerBankDetails: formatOwnerBankDetails(ownerProfile?.payout_bank_details),
    sessionDate: row.session_date,
    slotStart: row.slot_start,
    slotEnd: row.slot_end,
    status: row.status,
    paymentStatus: row.payment_status,
    priceSnapshotBdt: Number(row.price_snapshot_bdt),
    ownerResponseDeadlineAt: row.owner_response_deadline_at,
    paymentDeadlineAt: row.payment_deadline_at,
    customerNotes: row.customer_notes,
    rejectionReason: row.rejection_reason,
    createdAt: row.created_at,
    pendingCancellation: pendingCancel
      ? {
          id: pendingCancel.id,
          reason: pendingCancel.reason,
          status: pendingCancel.status,
          createdAt: pendingCancel.created_at,
        }
      : null,
    statusHistory: [...(row.booking_status_history ?? [])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((h) => ({
        id: h.id,
        fromStatus: h.from_status,
        toStatus: h.to_status,
        reason: h.reason,
        createdAt: h.created_at,
      })),
  };
}

const BOOKING_DETAIL_SELECT = `
  id,
  booking_reference,
  turf_id,
  customer_id,
  owner_id,
  session_date,
  slot_start,
  slot_end,
  status,
  payment_status,
  price_snapshot_bdt,
  owner_response_deadline_at,
  payment_deadline_at,
  customer_notes,
  rejection_reason,
  created_at,
  turf:turfs!bookings_turf_id_fkey (
    name,
    slug,
    area,
    city
  ),
  customer:users!bookings_customer_id_fkey (
    full_name,
    email,
    phone
  ),
  owner:users!bookings_owner_id_fkey (
    full_name,
    phone,
    owner_profiles!owner_profiles_user_id_fkey (
      payout_bkash_number,
      payout_nagad_number,
      payout_bank_details,
      business_phone
    )
  ),
  cancellation_requests (
    id,
    reason,
    status,
    created_at
  ),
  booking_status_history (
    id,
    from_status,
    to_status,
    reason,
    created_at
  )
`;

export async function listCustomerBookings(): Promise<BookingListItem[]> {
  const user = await requireRole(["customer", "admin"]);

  // Keep statuses fresh if admin client is configured
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    await runBookingExpirationSweep().catch(() => {});
  }

  // Use service client strictly filtered by customer_id so customer sees owner payout details cleanly
  // (owner_profiles is RLS-restricted from direct customer SELECT)
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const adminClient = createSupabaseAdminClient();
    const { data, error } = await adminClient
      .from("bookings")
      .select(BOOKING_DETAIL_SELECT)
      .eq("customer_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw mapPostgresError(error);
    return ((data ?? []) as unknown as RawBookingRow[]).map(mapBookingRow);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("bookings")
    .select(
      `
      id, booking_reference, turf_id, customer_id, owner_id, session_date,
      slot_start, slot_end, status, payment_status, price_snapshot_bdt,
      owner_response_deadline_at, payment_deadline_at, customer_notes,
      rejection_reason, created_at,
      turf:turfs!bookings_turf_id_fkey ( name, slug, area, city ),
      cancellation_requests ( id, reason, status, created_at ),
      booking_status_history ( id, from_status, to_status, reason, created_at )
    `,
    )
    .eq("customer_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw mapPostgresError(error);
  return ((data ?? []) as unknown as RawBookingRow[]).map(mapBookingRow);
}

export async function listOwnerBookings(): Promise<BookingListItem[]> {
  const owner = await requireRole(["owner"]);

  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    await runBookingExpirationSweep().catch(() => {});
    const adminClient = createSupabaseAdminClient();
    // Strictly scoped to owner.id while providing customer name/phone needed for fulfillment (PRD 5.4)
    const { data, error } = await adminClient
      .from("bookings")
      .select(BOOKING_DETAIL_SELECT)
      .eq("owner_id", owner.id)
      .order("created_at", { ascending: false })
      .limit(150);

    if (error) throw mapPostgresError(error);
    return ((data ?? []) as unknown as RawBookingRow[]).map(mapBookingRow);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("bookings")
    .select(
      `
      id, booking_reference, turf_id, customer_id, owner_id, session_date,
      slot_start, slot_end, status, payment_status, price_snapshot_bdt,
      owner_response_deadline_at, payment_deadline_at, customer_notes,
      rejection_reason, created_at,
      turf:turfs!bookings_turf_id_fkey ( name, slug, area, city ),
      cancellation_requests ( id, reason, status, created_at ),
      booking_status_history ( id, from_status, to_status, reason, created_at )
    `,
    )
    .eq("owner_id", owner.id)
    .order("created_at", { ascending: false })
    .limit(150);

  if (error) throw mapPostgresError(error);
  return ((data ?? []) as unknown as RawBookingRow[]).map(mapBookingRow);
}

export interface AdminBookingsPageResult {
  items: BookingListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function listAllBookingsForAdmin(filters?: {
  status?: string;
  paymentStatus?: string;
  search?: string;
  createdFrom?: string;
  createdTo?: string;
  sessionFrom?: string;
  sessionTo?: string;
  area?: string;
  page?: number;
  pageSize?: number;
}): Promise<AdminBookingsPageResult> {
  await requireRole(["admin"]);
  await runBookingExpirationSweep().catch(() => {});

  const page = Math.max(1, Number(filters?.page ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(filters?.pageSize ?? 25) || 25));

  const adminClient = createSupabaseAdminClient();
  let query = adminClient
    .from("bookings")
    .select(BOOKING_DETAIL_SELECT, { count: "exact" })
    .order("created_at", { ascending: false });

  if (
    filters?.status &&
    filters.status !== "all" &&
    filters.status in BOOKING_STATUS_LABELS
  ) {
    query = query.eq("status", filters.status as BookingStatus);
  }
  if (
    filters?.paymentStatus &&
    filters.paymentStatus !== "all" &&
    filters.paymentStatus in PAYMENT_STATUS_LABELS
  ) {
    query = query.eq("payment_status", filters.paymentStatus as PaymentStatus);
  }
  if (filters?.createdFrom && /^\d{4}-\d{2}-\d{2}$/.test(filters.createdFrom)) {
    query = query.gte("created_at", `${filters.createdFrom}T00:00:00+06:00`);
  }
  if (filters?.createdTo && /^\d{4}-\d{2}-\d{2}$/.test(filters.createdTo)) {
    query = query.lte("created_at", `${filters.createdTo}T23:59:59+06:00`);
  }
  if (filters?.sessionFrom && /^\d{4}-\d{2}-\d{2}$/.test(filters.sessionFrom)) {
    query = query.gte("session_date", filters.sessionFrom);
  }
  if (filters?.sessionTo && /^\d{4}-\d{2}-\d{2}$/.test(filters.sessionTo)) {
    query = query.lte("session_date", filters.sessionTo);
  }

  const q = filters?.search?.trim().toLowerCase() ?? "";
  const areaFilter = filters?.area?.trim().toLowerCase() ?? "";

  if (!q && !areaFilter) {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, count, error } = await query.range(from, to);
    if (error) throw mapPostgresError(error);
    const total = count ?? 0;
    return {
      items: ((data ?? []) as unknown as RawBookingRow[]).map(mapBookingRow),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  const { data, error } = await query.limit(500);
  if (error) throw mapPostgresError(error);

  const filtered = ((data ?? []) as unknown as RawBookingRow[])
    .map(mapBookingRow)
    .filter((b) => {
      const matchesQ =
        !q ||
        b.bookingReference.toLowerCase().includes(q) ||
        b.turfName.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        b.ownerName.toLowerCase().includes(q) ||
        b.turfArea.toLowerCase().includes(q);
      const matchesArea =
        !areaFilter ||
        b.turfArea.toLowerCase().includes(areaFilter) ||
        b.turfCity.toLowerCase().includes(areaFilter);
      return matchesQ && matchesArea;
    });

  const total = filtered.length;
  const from = (page - 1) * pageSize;
  return {
    items: filtered.slice(from, from + pageSize),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
