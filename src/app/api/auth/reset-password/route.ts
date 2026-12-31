import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { resetPasswordSchema } from "@/lib/validators/auth";
import { completePasswordReset } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "auth:reset-password",
      limit: 5,
      windowMs: 300_000,
    });
    const body = await request.json();
    const parsed = resetPasswordSchema.parse(body);
    await completePasswordReset(parsed.password);

    return NextResponse.json(
      { data: { updated: true } },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
