import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { uuidSchema } from "@/lib/validators/common";
import { requireRole } from "@/services/auth-context.service";
import { getPaymentEvidenceSignedUrl } from "@/services/payment.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    await requireRole(["customer", "owner", "admin"]);
    const paymentId = uuidSchema.parse(
      request.nextUrl.searchParams.get("paymentId") ?? "",
    );
    const result = await getPaymentEvidenceSignedUrl(paymentId);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
