import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { customerRegisterSchema } from "@/lib/validators/auth";
import { registerCustomer } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "auth:register",
      limit: 5,
      windowMs: 300_000,
    });
    const body = await request.json();
    const parsed = customerRegisterSchema.parse(body);
    const result = await registerCustomer(parsed);

    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
