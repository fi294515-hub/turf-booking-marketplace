import { NextResponse, type NextRequest } from "next/server";

import { ValidationError, toErrorResponse } from "@/lib/errors";
import { updateGlobalPoliciesSchema } from "@/lib/validators/commission";
import { requireRole } from "@/services/auth-context.service";
import { updatePlatformSetting } from "@/services/platform-settings.service";

export async function PATCH(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = updateGlobalPoliciesSchema.parse(body);

    const updates: Promise<void>[] = [];

    if (parsed.defaultCommissionPercent !== undefined) {
      updates.push(
        updatePlatformSetting({
          key: "default_commission_percent",
          value: parsed.defaultCommissionPercent,
          reason: parsed.reason,
        }),
      );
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

    if (updates.length === 0) {
      throw new ValidationError("Specify at least one policy setting to update.");
    }

    await Promise.all(updates);

    return NextResponse.json(
      { data: { updated: true } },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
