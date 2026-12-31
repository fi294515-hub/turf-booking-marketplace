import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { forgotPasswordSchema } from "@/lib/validators/auth";
import { requestPasswordReset } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "auth:forgot-password",
      limit: 5,
      windowMs: 300_000,
    });
    const body = await request.json();
    const parsed = forgotPasswordSchema.parse(body);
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
