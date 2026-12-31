import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { reportReviewSchema } from "@/lib/validators/experience";
import { requireAuth } from "@/services/auth-context.service";
import { reportReviewAsUser } from "@/services/reviews.service";

export async function POST(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "reviews:report",
      limit: 10,
      windowMs: 60_000,
    });
    await requireAuth();
    const body = await request.json();
    const parsed = reportReviewSchema.parse(body);
    const result = await reportReviewAsUser(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
