import "server-only";

import { mapPostgresError } from "@/lib/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UpdateCustomerProfileInput } from "@/lib/validators/experience";
import { requireRole } from "@/services/auth-context.service";

export interface CustomerOverviewSummary {
  totalBookings: number;
  pendingCount: number;
  confirmedCount: number;
  completedCount: number;
  cancelledCount: number;
  favoritesCount: number;
  unreadNotificationsCount: number;
  preferredCity: string;
  preferredArea: string | null;
}

export async function getCustomerOverviewSummary(): Promise<CustomerOverviewSummary> {
  const user = await requireRole(["customer", "admin"]);
  const supabase = await createSupabaseServerClient();

  const [bookingsRes, favRes, notifRes, profileRes] = await Promise.all([
    supabase
      .from("bookings")
      .select("status")
      .eq("customer_id", user.id),
    supabase
      .from("favorites")
      .select("id", { count: "exact", head: true })
      .eq("customer_id", user.id),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false),
    supabase
      .from("customer_profiles")
      .select("preferred_city, preferred_area")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (bookingsRes.error) throw mapPostgresError(bookingsRes.error);
  if (favRes.error) throw mapPostgresError(favRes.error);
  if (notifRes.error) throw mapPostgresError(notifRes.error);
  if (profileRes.error) throw mapPostgresError(profileRes.error);

  const rows = bookingsRes.data ?? [];
  let pendingCount = 0;
  let confirmedCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;

  for (const r of rows) {
    if (
      r.status === "pending_owner_approval" ||
      r.status === "accepted_awaiting_payment" ||
      r.status === "payment_verification_pending"
    ) {
      pendingCount += 1;
    } else if (r.status === "confirmed") {
      confirmedCount += 1;
    } else if (r.status === "completed") {
      completedCount += 1;
    } else if (
      r.status === "cancelled" ||
      r.status === "rejected" ||
      r.status === "expired"
    ) {
      cancelledCount += 1;
    }
  }

  return {
    totalBookings: rows.length,
    pendingCount,
    confirmedCount,
    completedCount,
    cancelledCount,
    favoritesCount: favRes.count ?? 0,
    unreadNotificationsCount: notifRes.count ?? 0,
    preferredCity: profileRes.data?.preferred_city ?? "Dhaka",
    preferredArea: profileRes.data?.preferred_area ?? null,
  };
}

export async function updateCustomerProfile(input: UpdateCustomerProfileInput) {
  const user = await requireRole(["customer", "admin"]);
  const supabase = await createSupabaseServerClient();

  const normalizedPhone =
    input.phone && input.phone.trim().length > 0 ? input.phone.trim() : null;

  const { error: userErr } = await supabase
    .from("users")
    .update({
      full_name: input.fullName,
      phone: normalizedPhone,
    })
    .eq("id", user.id);

  if (userErr) throw mapPostgresError(userErr);

  const { error: profErr } = await supabase
    .from("customer_profiles")
    .upsert(
      {
        user_id: user.id,
        preferred_city: input.preferredCity,
        preferred_area: input.preferredArea?.trim() || null,
      },
      { onConflict: "user_id" },
    );

  if (profErr) throw mapPostgresError(profErr);

  return { updated: true };
}
