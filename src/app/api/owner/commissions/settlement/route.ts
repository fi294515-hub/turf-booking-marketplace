import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { ownerSubmitSettlementSchema } from "@/lib/validators/commission";
import { requireRole } from "@/services/auth-context.service";
import { submitOwnerCommissionSettlement } from "@/services/commission.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["owner"]);
    const body = await request.json();
    const parsed = ownerSubmitSettlementSchema.parse(body);
    const result = await submitOwnerCommissionSettlement(parsed);
    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
