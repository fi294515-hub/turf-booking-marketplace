import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { uuidSchema } from "@/lib/validators/common";
import { requireRole } from "@/services/auth-context.service";
import { getPaymentEvidenceSignedUrl } from "@/services/payment.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const actor = await requireRole(["customer", "owner", "admin"]);
    await Promise.all([
      enforceDistributedRateLimit(request, {
        namespace: "payments:evidence:user",
        limit: 20,
        windowMs: 5 * 60_000,
        subjectKey: actor.id,
        scope: "subject",
      }),
      enforceDistributedRateLimit(request, {
        namespace: "payments:evidence:ip",
        limit: 60,
        windowMs: 5 * 60_000,
        scope: "ip",
      }),
    ]);

    const paymentId = uuidSchema.parse(
      request.nextUrl.searchParams.get("paymentId") ?? "",
    );

    const ipAddress =
      request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip")?.trim() ??
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      null;
    const userAgent = request.headers.get("user-agent") ?? null;

    const result = await getPaymentEvidenceSignedUrl(paymentId, {
      ipAddress,
      userAgent,
    });

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
