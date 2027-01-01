import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { reconcilePaymentSchema } from "@/lib/validators/payment";
import { reconcilePaymentAsAdmin } from "@/services/payment.service";

export async function POST(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "admin:payments:reconcile",
      limit: 30,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = reconcilePaymentSchema.parse(body);
    const result = await reconcilePaymentAsAdmin(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
