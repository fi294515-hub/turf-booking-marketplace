import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { submitReviewSchema } from "@/lib/validators/experience";
import { requireRole } from "@/services/auth-context.service";
import { submitCustomerReview } from "@/services/reviews.service";

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(["customer", "admin"]);
    // 3 review submissions / hour / user (+ CGNAT-safe IP ceiling)
    await Promise.all([
      enforceDistributedRateLimit(request, {
        namespace: "reviews:create:user",
        limit: 3,
        windowMs: 60 * 60_000,
        subjectKey: user.id,
        scope: "subject",
      }),
      enforceDistributedRateLimit(request, {
        namespace: "reviews:create:ip",
        limit: 15,
        windowMs: 60 * 60_000,
        scope: "ip",
      }),
    ]);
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
