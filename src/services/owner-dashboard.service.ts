import "server-only";

import { mapPostgresError } from "@/lib/errors";
import {
  assertSupabaseAdminConfigured,
  createSupabaseAdminClient,
} from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parseNumericStringToPaisa } from "@/lib/utils/currency";
import { getDhakaDateKey, getDhakaDayUtcBounds } from "@/lib/utils/datetime";
import { requireRole } from "@/services/auth-context.service";
import { runBookingExpirationSweepIfStale } from "@/services/booking.service";
import type { BookingStatus, PaymentStatus } from "@/types/domain";

export interface OwnerOverviewMetrics {
  todayRequestsCount: number;
  pendingRequestsCount: number;
  acceptedAwaitingPaymentCount: number;
  paymentVerificationPendingCount: number;
  confirmedBookingsCount: number;
  upcomingConfirmedCount: number;
  completedBookingsCount: number;
  rejectedBookingsCount: number;
  cancellationRequestsCount: number;
  confirmedBookingValuePaisa: number;
  outstandingCommissionPaisa: number;
  assignedTurfsCount: number;
  unreadNotificationsCount: number;
}

export interface OwnerCalendarBooking {
  id: string;
  bookingReference: string;
  turfId: string;
  turfName: string;
  sessionDate: string;
  slotStart: string;
  slotEnd: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  priceSnapshotBdt: number;
}

export interface OwnerCalendarBlock {
  id: string;
  turfId: string;
  turfName: string;
  startsAt: string;
  endsAt: string;
  reason: string;
  blockType: string;
}

export interface OwnerNotificationItem {
  id: string;
  eventType: string;
  title: string;
  body: string;
  actionUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

/**
 * Computes real owner dashboard metrics strictly scoped to the signed-in owner via RLS.
 * Separates booking requests from confirmed bookings (PRD 5.1).
 */
export async function getOwnerOverviewMetrics(): Promise<OwnerOverviewMetrics> {
  const owner = await requireRole(["owner"]);
  assertSupabaseAdminConfigured();
  await runBookingExpirationSweepIfStale();
  const supabase = await createSupabaseServerClient();

  const todayDhaka = getDhakaDateKey();
  const { startUtc, endExclusiveUtc } = getDhakaDayUtcBounds(todayDhaka);
  const nowIso = new Date().toISOString();

  const adminClient = createSupabaseAdminClient();
  const [bookingsRes, turfsRes, commissionSummaryRes, notifRes] =
    await Promise.all([
      supabase
        .from("bookings")
        .select(
          "id, status, payment_status, price_snapshot_bdt, slot_start, created_at",
        )
        .eq("owner_id", owner.id)
        .limit(10000),
      supabase
        .from("turfs")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", owner.id),
      adminClient.rpc("engine_commission_dashboard_summary", {
        p_owner_id: owner.id,
      }),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", owner.id)
        .eq("is_read", false),
    ]);

  if (bookingsRes.error) throw mapPostgresError(bookingsRes.error);
  if (turfsRes.error) throw mapPostgresError(turfsRes.error);
  if (commissionSummaryRes.error)
    throw mapPostgresError(commissionSummaryRes.error);
  if (notifRes.error) throw mapPostgresError(notifRes.error);

  const metrics: OwnerOverviewMetrics = {
    todayRequestsCount: 0,
    pendingRequestsCount: 0,
    acceptedAwaitingPaymentCount: 0,
    paymentVerificationPendingCount: 0,
    confirmedBookingsCount: 0,
    upcomingConfirmedCount: 0,
    completedBookingsCount: 0,
    rejectedBookingsCount: 0,
    cancellationRequestsCount: 0,
    confirmedBookingValuePaisa: 0,
    outstandingCommissionPaisa: 0,
    assignedTurfsCount: turfsRes.count ?? 0,
    unreadNotificationsCount: notifRes.count ?? 0,
  };

  for (const b of bookingsRes.data ?? []) {
    if (b.created_at >= startUtc && b.created_at < endExclusiveUtc) {
      metrics.todayRequestsCount += 1;
    }

    switch (b.status) {
      case "pending_owner_approval":
        metrics.pendingRequestsCount += 1;
        break;
      case "accepted_awaiting_payment":
        metrics.acceptedAwaitingPaymentCount += 1;
        break;
      case "payment_verification_pending":
        metrics.paymentVerificationPendingCount += 1;
        break;
      case "confirmed":
        metrics.confirmedBookingsCount += 1;
        metrics.confirmedBookingValuePaisa += parseNumericStringToPaisa(
          Number(b.price_snapshot_bdt).toFixed(2),
        );
        if (b.slot_start >= nowIso) {
          metrics.upcomingConfirmedCount += 1;
        }
        break;
      case "completed":
        metrics.completedBookingsCount += 1;
        metrics.confirmedBookingValuePaisa += parseNumericStringToPaisa(
          Number(b.price_snapshot_bdt).toFixed(2),
        );
        break;
      case "rejected":
        metrics.rejectedBookingsCount += 1;
        break;
      case "cancellation_requested":
        metrics.cancellationRequestsCount += 1;
        break;
    }
  }

  const summaryData = (commissionSummaryRes.data ?? {}) as {
    outstandingCommissionBdt?: number | string;
  };
  metrics.outstandingCommissionPaisa = Math.max(
    0,
    parseNumericStringToPaisa(
      Number(summaryData.outstandingCommissionBdt ?? 0).toFixed(2),
    ),
  );

  return metrics;
}

export async function getOwnerBookingCalendar(params?: {
  turfId?: string;
  fromDate?: string;
  days?: number;
}): Promise<{
  fromDate: string;
  toDate: string;
  turfs: { id: string; slug: string; name: string; area: string }[];
  bookings: OwnerCalendarBooking[];
  blockedPeriods: OwnerCalendarBlock[];
}> {
  const owner = await requireRole(["owner"]);
  const supabase = await createSupabaseServerClient();

  const fromDate = params?.fromDate ?? getDhakaDateKey();
  const spanDays = Math.min(31, Math.max(1, params?.days ?? 7));
  const { startUtc } = getDhakaDayUtcBounds(fromDate);
  const endDateObj = new Date(
    new Date(startUtc).getTime() + spanDays * 24 * 60 * 60 * 1000,
  );
  const endExclusiveUtc = endDateObj.toISOString();
  const toDate = getDhakaDateKey(new Date(endDateObj.getTime() - 1000));

  const { data: turfsData, error: turfsErr } = await supabase
    .from("turfs")
    .select("id, slug, name, area")
    .eq("owner_id", owner.id)
    .order("name", { ascending: true });

  if (turfsErr) throw mapPostgresError(turfsErr);
  const turfs = turfsData ?? [];
  const turfNameMap = new Map(turfs.map((t) => [t.id, t.name]));

  if (turfs.length === 0) {
    return { fromDate, toDate, turfs: [], bookings: [], blockedPeriods: [] };
  }

  const targetTurfIds =
    params?.turfId && turfNameMap.has(params.turfId)
      ? [params.turfId]
      : turfs.map((t) => t.id);

  const [bookingsRes, blocksRes] = await Promise.all([
    supabase
      .from("bookings")
      .select(
        "id, booking_reference, turf_id, session_date, slot_start, slot_end, status, payment_status, price_snapshot_bdt",
      )
      .eq("owner_id", owner.id)
      .in("turf_id", targetTurfIds)
      .lt("slot_start", endExclusiveUtc)
      .gt("slot_end", startUtc)
      .order("slot_start", { ascending: true }),
    supabase
      .from("blocked_periods")
      .select("id, turf_id, starts_at, ends_at, reason, block_type")
      .in("turf_id", targetTurfIds)
      .lt("starts_at", endExclusiveUtc)
      .gt("ends_at", startUtc)
      .order("starts_at", { ascending: true }),
  ]);

  if (bookingsRes.error) throw mapPostgresError(bookingsRes.error);
  if (blocksRes.error) throw mapPostgresError(blocksRes.error);

  return {
    fromDate,
    toDate,
    turfs,
    bookings: (bookingsRes.data ?? []).map((b) => ({
      id: b.id,
      bookingReference: b.booking_reference,
      turfId: b.turf_id,
      turfName: turfNameMap.get(b.turf_id) ?? "Assigned Turf",
      sessionDate: b.session_date,
      slotStart: b.slot_start,
      slotEnd: b.slot_end,
      status: b.status as BookingStatus,
      paymentStatus: b.payment_status as PaymentStatus,
      priceSnapshotBdt: Number(b.price_snapshot_bdt),
    })),
    blockedPeriods: (blocksRes.data ?? []).map((bp) => ({
      id: bp.id,
      turfId: bp.turf_id,
      turfName: turfNameMap.get(bp.turf_id) ?? "Assigned Turf",
      startsAt: bp.starts_at,
      endsAt: bp.ends_at,
      reason: bp.reason,
      blockType: bp.block_type,
    })),
  };
}

export async function listOwnerNotifications(): Promise<
  OwnerNotificationItem[]
> {
  const owner = await requireRole(["owner"]);
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("notifications")
    .select("id, event_type, title, body, action_url, is_read, created_at")
    .eq("user_id", owner.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) throw mapPostgresError(error);

  return (data ?? []).map((n) => ({
    id: n.id,
    eventType: n.event_type,
    title: n.title,
    body: n.body,
    actionUrl: n.action_url,
    isRead: n.is_read,
    createdAt: n.created_at,
  }));
}

export async function markOwnerNotificationRead(notificationId?: string) {
  const owner = await requireRole(["owner"]);
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("user_id", owner.id)
    .eq("is_read", false);

  if (notificationId) {
    query = query.eq("id", notificationId);
  }

  const { error } = await query;
  if (error) throw mapPostgresError(error);
  return { updated: true };
}
