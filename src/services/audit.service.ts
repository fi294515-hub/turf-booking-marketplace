import "server-only";

import { mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";
import type { UserRole } from "@/types/domain";

export interface AuditLogInput {
  actorId: string | null;
  actorRole: UserRole | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeState?: Json | null;
  afterState?: Json | null;
  reason?: string | null;
  ipAddress?: string | null;
}

/**
 * Appends an immutable record to `public.audit_logs`.
 */
export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  const adminClient = createSupabaseAdminClient();

  const { error } = await adminClient.from("audit_logs").insert({
    actor_id: input.actorId,
    actor_role: input.actorRole,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    before_state: input.beforeState ?? null,
    after_state: input.afterState ?? null,
    reason: input.reason ?? null,
    ip_address: input.ipAddress ?? null,
  });

  if (error) {
    throw mapPostgresError(error);
  }
}
