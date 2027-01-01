import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { updateSecurityContactSchema } from "@/lib/validators/admin-security";
import { updateSecurityContactEmail } from "@/services/admin-security.service";

export async function PATCH(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "admin:security:contact",
      limit: 10,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = updateSecurityContactSchema.parse(body);
    const result = await updateSecurityContactEmail(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
