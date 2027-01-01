import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { forgotPasswordSchema } from "@/lib/validators/auth";
import { requestPasswordReset } from "@/services/auth.service";

const ONE_HOUR_MS = 60 * 60_000;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = forgotPasswordSchema.parse(body);

    // 3 attempts / hour / account (+ CGNAT-safe shared-IP ceiling)
    await Promise.all([
      enforceDistributedRateLimit(request, {
        namespace: "auth:forgot-password:account",
        limit: 3,
        windowMs: ONE_HOUR_MS,
        subjectKey: parsed.email,
        scope: "subject",
      }),
      enforceDistributedRateLimit(request, {
        namespace: "auth:forgot-password:ip",
        limit: 15,
        windowMs: ONE_HOUR_MS,
        scope: "ip",
      }),
    ]);

    await requestPasswordReset(parsed.email);

    return NextResponse.json(
      {
        data: {
          message:
            "If an account exists for that email address, a password reset link has been sent.",
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
