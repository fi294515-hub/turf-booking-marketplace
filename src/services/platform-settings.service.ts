import "server-only";

import { DEFAULT_PLATFORM_POLICIES } from "@/lib/config/constants";
import { mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { PlatformPolicyDefaults } from "@/types/domain";
import { recordAuditLog } from "@/services/audit.service";
import { requireRole } from "@/services/auth-context.service";

function parseNumericSetting(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseBooleanSetting(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
}

/**
 * Reads runtime business policies from `public.platform_settings`,
 * falling back cleanly to DEFAULT_PLATFORM_POLICIES only if a key is absent.
 */
export async function getPlatformPolicies(): Promise<PlatformPolicyDefaults> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("platform_settings")
    .select("key, value");

  if (error) {
    throw mapPostgresError(error);
  }

  const map = new Map<string, unknown>(
    (data ?? []).map((row) => [row.key, row.value]),
  );

  return {
    defaultCommissionPercent: parseNumericSetting(
      map.get("default_commission_percent"),
      DEFAULT_PLATFORM_POLICIES.defaultCommissionPercent,
    ),
    ownerResponseDeadlineMinutes: parseNumericSetting(
      map.get("owner_response_deadline_minutes"),
      DEFAULT_PLATFORM_POLICIES.ownerResponseDeadlineMinutes,
    ),
    customerPaymentDeadlineMinutes: parseNumericSetting(
      map.get("customer_payment_deadline_minutes"),
      DEFAULT_PLATFORM_POLICIES.customerPaymentDeadlineMinutes,
    ),
    defaultSlotDurationMinutes: parseNumericSetting(
      map.get("default_slot_duration_minutes"),
      DEFAULT_PLATFORM_POLICIES.defaultSlotDurationMinutes,
    ),
    cashAtVenueEnabled: parseBooleanSetting(
      map.get("cash_at_venue_enabled"),
      DEFAULT_PLATFORM_POLICIES.cashAtVenueEnabled,
    ),
  };
}

/**
 * Updates a configurable platform setting (strictly admin-only, audit-logged).
 */
export async function updatePlatformSetting(params: {
  key: string;
  value: NonNullable<Json>;
  reason?: string;
}): Promise<void> {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data: existing, error: fetchError } = await adminClient
    .from("platform_settings")
    .select("key, value")
    .eq("key", params.key)
    .maybeSingle();

  if (fetchError) {
    throw mapPostgresError(fetchError);
  }

  const { error: updateError } = await adminClient
    .from("platform_settings")
    .update({
      value: params.value,
      updated_by: admin.id,
    })
    .eq("key", params.key);

  if (updateError) {
    throw mapPostgresError(updateError);
  }

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "platform_setting.updated",
    entityType: "platform_settings",
    beforeState: existing ? { value: existing.value } : null,
    afterState: { key: params.key, value: params.value },
    reason: params.reason ?? "Admin updated platform policy setting",
  });
}
