import "server-only";

import { mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/services/auth-context.service";

export interface AdminOverviewMetrics {
  totalCustomers: number;
  totalOwners: number;
  pendingOwnerVerifications: number;
  totalApprovedTurfs: number;
  pendingTurfApprovals: number;
  suspendedTurfs: number;
  totalBookings: number;
}

export interface AuditLogListItem {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  reason: string | null;
  beforeState: unknown;
  afterState: unknown;
  createdAt: string;
}

/**
 * Computes real platform-wide counts directly from PostgreSQL (zero hardcoded demo numbers).
 */
export async function getAdminOverviewMetrics(): Promise<AdminOverviewMetrics> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const [
    customersRes,
    ownersRes,
    pendingOwnersRes,
    approvedTurfsRes,
    pendingTurfsRes,
    suspendedTurfsRes,
    bookingsRes,
  ] = await Promise.all([
    adminClient
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("role", "customer"),
    adminClient
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("role", "owner"),
    adminClient
      .from("owner_profiles")
      .select("user_id", { count: "exact", head: true })
      .eq("verification_status", "pending"),
    adminClient
      .from("turfs")
      .select("id", { count: "exact", head: true })
      .eq("approval_status", "approved")
      .eq("is_active", true),
    adminClient
      .from("turfs")
      .select("id", { count: "exact", head: true })
      .eq("approval_status", "pending_review"),
    adminClient
      .from("turfs")
      .select("id", { count: "exact", head: true })
      .eq("approval_status", "suspended"),
    adminClient
      .from("bookings")
      .select("id", { count: "exact", head: true }),
  ]);

  for (const res of [
    customersRes,
    ownersRes,
    pendingOwnersRes,
    approvedTurfsRes,
    pendingTurfsRes,
    suspendedTurfsRes,
    bookingsRes,
  ]) {
    if (res.error) throw mapPostgresError(res.error);
  }

  return {
    totalCustomers: customersRes.count ?? 0,
    totalOwners: ownersRes.count ?? 0,
    pendingOwnerVerifications: pendingOwnersRes.count ?? 0,
    totalApprovedTurfs: approvedTurfsRes.count ?? 0,
    pendingTurfApprovals: pendingTurfsRes.count ?? 0,
    suspendedTurfs: suspendedTurfsRes.count ?? 0,
    totalBookings: bookingsRes.count ?? 0,
  };
}

export async function listAuditLogsForAdmin(params?: {
  entityType?: string;
  page?: number;
  pageSize?: number;
}): Promise<{
  items: AuditLogListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const rawPage = Number(params?.page ?? 1);
  const rawPageSize = Number(params?.pageSize ?? 25);
  const page = Number.isFinite(rawPage) ? Math.max(1, Math.trunc(rawPage)) : 1;
  const pageSize = Number.isFinite(rawPageSize)
    ? Math.min(100, Math.max(1, Math.trunc(rawPageSize)))
    : 25;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = adminClient
    .from("audit_logs")
    .select(
      `
      id,
      actor_id,
      actor_role,
      action,
      entity_type,
      entity_id,
      reason,
      before_state,
      after_state,
      created_at,
      actor:users!audit_logs_actor_id_fkey (
        full_name
      )
    `,
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(from, to);

  if (params?.entityType && params.entityType !== "all") {
    query = query.eq("entity_type", params.entityType);
  }

  const { data, count, error } = await query;
  if (error) throw mapPostgresError(error);

  const total = count ?? 0;
  const items: AuditLogListItem[] = (data ?? []).map((row) => {
    const actor = row.actor as unknown as { full_name: string } | null;
    return {
      id: row.id,
      actorId: row.actor_id,
      actorName: actor?.full_name ?? "System",
      actorRole: row.actor_role,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      reason: row.reason,
      beforeState: row.before_state,
      afterState: row.after_state,
      createdAt: row.created_at,
    };
  });

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: total > 0 ? Math.ceil(total / pageSize) : 0,
  };
}
