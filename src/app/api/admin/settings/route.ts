import { NextResponse, type NextRequest } from "next/server";

import { ValidationError, toErrorResponse } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { updateGlobalPoliciesSchema } from "@/lib/validators/commission";
import { createAdminApprovalRequest } from "@/services/admin-security.service";
import { requireRecentAdminAuth } from "@/services/auth-context.service";
import { updatePlatformSetting } from "@/services/platform-settings.service";

export async function PATCH(request: NextRequest) {
  try {
    await requireRecentAdminAuth();
    const body = await request.json();
    const parsed = updateGlobalPoliciesSchema.parse(body);

    const adminClient = createSupabaseAdminClient();
    const { count: activeAdmins } = await adminClient
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin")
      .eq("status", "active");

    const updates: Promise<void>[] = [];
    let pendingCommissionApprovalId: string | null = null;

    if (parsed.defaultCommissionPercent !== undefined) {
      if ((activeAdmins ?? 0) >= 2) {
        const req = await createAdminApprovalRequest({
          actionType: "update_commission_policy",
          targetUserId: null,
          payload: {
            key: "default_commission_percent",
            value: parsed.defaultCommissionPercent,
          },
          reason: parsed.reason,
        });
        pendingCommissionApprovalId = req.requestId;
      } else {
        updates.push(
          updatePlatformSetting({
            key: "default_commission_percent",
            value: parsed.defaultCommissionPercent,
            reason: parsed.reason,
          }),
        );
      }
    }
    if (parsed.ownerResponseDeadlineMinutes !== undefined) {
      updates.push(
        updatePlatformSetting({
          key: "owner_response_deadline_minutes",
          value: parsed.ownerResponseDeadlineMinutes,
          reason: parsed.reason,
        }),
      );
    }
    if (parsed.customerPaymentDeadlineMinutes !== undefined) {
      updates.push(
        updatePlatformSetting({
          key: "customer_payment_deadline_minutes",
          value: parsed.customerPaymentDeadlineMinutes,
          reason: parsed.reason,
        }),
      );
    }
    if (parsed.cashAtVenueEnabled !== undefined) {
      updates.push(
        updatePlatformSetting({
          key: "cash_at_venue_enabled",
          value: parsed.cashAtVenueEnabled,
          reason: parsed.reason,
        }),
      );
    }
    if (parsed.commissionAccountingPolicy !== undefined) {
      updates.push(
        updatePlatformSetting({
          key: "commission_accounting_policy",
          value: parsed.commissionAccountingPolicy,
          reason: parsed.reason,
        }),
      );
    }

    if (updates.length === 0 && !pendingCommissionApprovalId) {
      throw new ValidationError("Specify at least one policy setting to update.");
    }

    await Promise.all(updates);

    return NextResponse.json(
      {
        data: {
          updated: updates.length > 0,
          pendingCommissionApprovalId,
        },
      },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
