import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { verifyPaymentSchema } from "@/lib/validators/payment";
import { requireRole } from "@/services/auth-context.service";
import { verifyDirectCustomerPayment } from "@/services/payment.service";

export async function POST(request: NextRequest) {
  try {
    const actor = await requireRole(["owner", "admin"]);
    await enforceDistributedRateLimit(request, {
      namespace: "payments:verify:user",
      limit: 30,
      windowMs: 60_000,
      subjectKey: actor.id,
      scope: "subject",
    });
    const body = await request.json();
    const parsed = verifyPaymentSchema.parse(body);
    const result = await verifyDirectCustomerPayment(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
