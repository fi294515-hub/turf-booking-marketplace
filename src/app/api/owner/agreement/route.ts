import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { ownerSignAgreementSchema } from "@/lib/validators/admin";
import { recordOwnerAgreementAcceptance } from "@/services/admin-owners.service";
import { requireRole } from "@/services/auth-context.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["owner"]);
    const body = await request.json();
    const parsed = ownerSignAgreementSchema.parse(body);

    const forwarded = request.headers.get("x-forwarded-for");
    const clientIp =
      forwarded?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";

    const result = await recordOwnerAgreementAcceptance({
      agreementVersion: parsed.agreementVersion,
      clientIp,
    });

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
