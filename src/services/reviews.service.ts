import "server-only";

import { revalidateTag } from "next/cache";

import { NotFoundError, mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AdminModerateReviewInput,
  OwnerRespondReviewInput,
  ReportReviewInput,
  SubmitReviewInput,
} from "@/lib/validators/experience";
import { recordAuditLog } from "@/services/audit.service";
import { requireAuth, requireRole } from "@/services/auth-context.service";

export interface ManagedReviewItem {
  id: string;
  bookingId: string;
  bookingReference: string;
  turfId: string;
  turfName: string;
  customerName: string;
  rating: number;
  comment: string | null;
  ownerResponse: string | null;
  ownerRespondedAt: string | null;
  moderationStatus: "published" | "flagged" | "hidden" | "removed";
  reportCount: number;
  createdAt: string;
}

export async function submitCustomerReview(input: SubmitReviewInput) {
  const customer = await requireRole(["customer", "admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc("engine_submit_review", {
    p_customer_id: customer.id,
    p_booking_id: input.bookingId,
    p_rating: input.rating,
    p_comment: input.comment ?? undefined,
  });

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Unable to record review.");

  revalidateTag("public-turfs", "max");
  return {
    reviewId: row.review_id,
    turfId: row.turf_id,
    rating: row.rating,
    moderationStatus: row.moderation_status,
  };
}

export async function listReviewedBookingIdsForCustomer(): Promise<string[]> {
  const user = await requireAuth();
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("reviews")
    .select("booking_id")
    .eq("customer_id", user.id);

  if (error) throw mapPostgresError(error);
  return (data ?? []).map((r) => r.booking_id);
}

export async function respondToReviewAsOwner(input: OwnerRespondReviewInput) {
  const owner = await requireRole(["owner"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc("engine_owner_respond_review", {
    p_owner_id: owner.id,
    p_review_id: input.reviewId,
    p_response: input.response,
  });

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Review not found.");

  revalidateTag("public-turfs", "max");
  return {
    reviewId: row.review_id,
    ownerRespondedAt: row.owner_responded_at,
  };
}

export async function reportReviewAsUser(input: ReportReviewInput) {
  const user = await requireAuth();
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc("engine_report_review", {
    p_reporter_id: user.id,
    p_review_id: input.reviewId,
    p_reason: input.reason,
  });

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Review not found.");

  revalidateTag("public-turfs", "max");
  return {
    reviewId: row.review_id,
    reportCount: row.report_count,
    moderationStatus: row.moderation_status,
  };
}

export async function moderateReviewAsAdmin(input: AdminModerateReviewInput) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc("engine_admin_moderate_review", {
    p_admin_id: admin.id,
    p_review_id: input.reviewId,
    p_moderation_status: input.moderationStatus,
  });

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Review not found.");

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "review.moderated",
    entityType: "reviews",
    entityId: input.reviewId,
    afterState: { moderationStatus: input.moderationStatus },
    reason: input.reason,
  });

  revalidateTag("public-turfs", "max");
  return {
    reviewId: row.review_id,
    moderationStatus: row.moderation_status,
  };
}

export async function listOwnerReviews(): Promise<ManagedReviewItem[]> {
  const owner = await requireRole(["owner"]);
  const supabase = await createSupabaseServerClient();

  const { data: ownerTurfs, error: turfsErr } = await supabase
    .from("turfs")
    .select("id, name")
    .eq("owner_id", owner.id);

  if (turfsErr) throw mapPostgresError(turfsErr);
  const turfIds = (ownerTurfs ?? []).map((t) => t.id);
  if (turfIds.length === 0) return [];

  const turfNameMap = new Map((ownerTurfs ?? []).map((t) => [t.id, t.name]));

  const { data, error } = await supabase
    .from("reviews")
    .select(
      `
      id, booking_id, turf_id, rating, comment, owner_response, owner_responded_at,
      moderation_status, report_count, created_at,
      booking:bookings!reviews_booking_id_fkey ( booking_reference )
    `,
    )
    .in("turf_id", turfIds)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw mapPostgresError(error);

  return (data ?? []).map((r) => {
    const bk = r.booking as unknown as { booking_reference: string } | null;
    return {
      id: r.id,
      bookingId: r.booking_id,
      bookingReference: bk?.booking_reference ?? "Booking",
      turfId: r.turf_id,
      turfName: turfNameMap.get(r.turf_id) ?? "Turf",
      customerName: "Verified Customer",
      rating: r.rating,
      comment: r.comment,
      ownerResponse: r.owner_response,
      ownerRespondedAt: r.owner_responded_at,
      moderationStatus: r.moderation_status as ManagedReviewItem["moderationStatus"],
      reportCount: r.report_count,
      createdAt: r.created_at,
    };
  });
}

export async function listAdminReviews(): Promise<ManagedReviewItem[]> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient
    .from("reviews")
    .select(
      `
      id, booking_id, turf_id, rating, comment, owner_response, owner_responded_at,
      moderation_status, report_count, created_at,
      booking:bookings!reviews_booking_id_fkey ( booking_reference ),
      turf:turfs!reviews_turf_id_fkey ( name ),
      customer:users!reviews_customer_id_fkey ( full_name )
    `,
    )
    .order("report_count", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(150);

  if (error) throw mapPostgresError(error);

  return (data ?? []).map((r) => {
    const bk = r.booking as unknown as { booking_reference: string } | null;
    const turf = r.turf as unknown as { name: string } | null;
    const cust = r.customer as unknown as { full_name: string } | null;
    return {
      id: r.id,
      bookingId: r.booking_id,
      bookingReference: bk?.booking_reference ?? "Booking",
      turfId: r.turf_id,
      turfName: turf?.name ?? "Turf",
      customerName: cust?.full_name ?? "Customer",
      rating: r.rating,
      comment: r.comment,
      ownerResponse: r.owner_response,
      ownerRespondedAt: r.owner_responded_at,
      moderationStatus: r.moderation_status as ManagedReviewItem["moderationStatus"],
      reportCount: r.report_count,
      createdAt: r.created_at,
    };
  });
}
