import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { loginSchema } from "@/lib/validators/auth";
import { signInWithPortalCheck } from "@/services/auth.service";

const FIFTEEN_MINUTES_MS = 15 * 60_000;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = loginSchema.parse(body);

    const isAdminPortal = parsed.portal === "admin";

    // Strict separate limits for Admin login vs Customer/Owner login, combining
    // per-account protection with CGNAT-safe IP limits to avoid mobile-network lockouts
    await Promise.all([
      enforceDistributedRateLimit(request, {
        namespace: isAdminPortal ? "auth:admin-login:account" : "auth:login:account",
        limit: isAdminPortal ? 3 : 5,
        windowMs: FIFTEEN_MINUTES_MS,
        subjectKey: parsed.email,
        scope: "subject",
      }),
      enforceDistributedRateLimit(request, {
        namespace: isAdminPortal ? "auth:admin-login:ip" : "auth:login:ip",
        limit: isAdminPortal ? 5 : 25,
        windowMs: FIFTEEN_MINUTES_MS,
        scope: "ip",
      }),
    ]);

    const result = await signInWithPortalCheck(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
