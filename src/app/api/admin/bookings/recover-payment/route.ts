import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { recoverLatePaymentSchema } from "@/lib/validators/admin-security";
import { requireRecentAdminAuth } from "@/services/auth-context.service";
import { recoverLatePaymentAsAdmin } from "@/services/payment.service";

/**
 * Authorized Admin-Only Late-Payment Recovery endpoint.
 * Requires verified admin MFA (AAL2) + fresh re-authentication (<= 15 min) + written reason.
 * Atomically verifies the released slot has NOT been re-booked before recovering.
 */
export async function POST(request: NextRequest) {
  try {
    const admin = await requireRecentAdminAuth();
    await enforceDistributedRateLimit(request, {
      namespace: "admin:bookings:recover-payment",
      limit: 10,
      windowMs: 60_000,
      subjectKey: admin.id,
      scope: "subject",
    });
    const body = await request.json();
    const parsed = recoverLatePaymentSchema.parse(body);
    const result = await recoverLatePaymentAsAdmin(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
