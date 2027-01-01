import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { customerRegisterSchema } from "@/lib/validators/auth";
import { registerCustomer } from "@/services/auth.service";

const ONE_HOUR_MS = 60 * 60_000;

export async function POST(request: NextRequest) {
  try {
    // 5 attempts / hour / IP (+ per-email guard)
    await enforceDistributedRateLimit(request, {
      namespace: "auth:register:ip",
      limit: 5,
      windowMs: ONE_HOUR_MS,
      scope: "ip",
    });
    const body = await request.json();
    const parsed = customerRegisterSchema.parse(body);

    await enforceDistributedRateLimit(request, {
      namespace: "auth:register:email",
      limit: 3,
      windowMs: ONE_HOUR_MS,
      subjectKey: parsed.email,
      scope: "subject",
    });

    const result = await registerCustomer(parsed);

    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
