import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { loginSchema } from "@/lib/validators/auth";
import { signInWithPortalCheck } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "auth:login",
      limit: 10,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = loginSchema.parse(body);
    const result = await signInWithPortalCheck(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
