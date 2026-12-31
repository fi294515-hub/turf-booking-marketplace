import "server-only";

import { mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/services/auth-context.service";
import type { AccountStatus } from "@/types/domain";

export interface AdminCustomerListItem {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  status: AccountStatus;
  suspendedReason: string | null;
  preferredCity: string | null;
  preferredArea: string | null;
  totalBookings: number;
  confirmedBookings: number;
  createdAt: string;
}

export async function listCustomersForAdmin(filters?: {
  search?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}): Promise<{
  items: AdminCustomerListItem[];
  total: number;
  page: number;
  totalPages: number;
}> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const page = Math.max(1, Number(filters?.page ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(filters?.pageSize ?? 25) || 25));

  let query = adminClient
    .from("users")
    .select(
      `
      id, email, full_name, phone, status, suspended_reason, created_at,
      customer_profiles!customer_profiles_user_id_fkey (
        preferred_city,
        preferred_area
      )
    `,
      { count: "exact" },
    )
    .eq("role", "customer")
    .order("created_at", { ascending: false });

  if (filters?.status === "active" || filters?.status === "suspended") {
    query = query.eq("status", filters.status);
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data: usersData, count, error } = await query.range(from, to);
  if (error) throw mapPostgresError(error);

  const userIds = (usersData ?? []).map((u) => u.id);
  const bookingsMap = new Map<string, { total: number; confirmed: number }>();

  if (userIds.length > 0) {
    const { data: bRows, error: bErr } = await adminClient
      .from("bookings")
      .select("customer_id, status")
      .in("customer_id", userIds);

    if (bErr) throw mapPostgresError(bErr);
    for (const row of bRows ?? []) {
      const stats = bookingsMap.get(row.customer_id) ?? {
        total: 0,
        confirmed: 0,
      };
      stats.total += 1;
      if (row.status === "confirmed" || row.status === "completed") {
        stats.confirmed += 1;
      }
      bookingsMap.set(row.customer_id, stats);
    }
  }

  const q = filters?.search?.trim().toLowerCase() ?? "";
  let items: AdminCustomerListItem[] = (usersData ?? []).map((row) => {
    const rawCp = row.customer_profiles as unknown as
      | { preferred_city: string | null; preferred_area: string | null }
      | { preferred_city: string | null; preferred_area: string | null }[]
      | null;
    const cp = Array.isArray(rawCp) ? (rawCp[0] ?? null) : rawCp;
    const bStats = bookingsMap.get(row.id) ?? { total: 0, confirmed: 0 };

    return {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      phone: row.phone,
      status: row.status as AccountStatus,
      suspendedReason: row.suspended_reason,
      preferredCity: cp?.preferred_city ?? null,
      preferredArea: cp?.preferred_area ?? null,
      totalBookings: bStats.total,
      confirmedBookings: bStats.confirmed,
      createdAt: row.created_at,
    };
  });

  if (q) {
    items = items.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q),
    );
  }

  const total = count ?? items.length;
  return {
    items,
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
