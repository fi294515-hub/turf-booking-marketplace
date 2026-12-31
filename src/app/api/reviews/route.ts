import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { submitReviewSchema } from "@/lib/validators/experience";
import { requireRole } from "@/services/auth-context.service";
import { submitCustomerReview } from "@/services/reviews.service";

export async function POST(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "reviews:create",
      limit: 10,
      windowMs: 60_000,
    });
    await requireRole(["customer", "admin"]);
    const body = await request.json();
    const parsed = submitReviewSchema.parse(body);
    const result = await submitCustomerReview(parsed);
    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
