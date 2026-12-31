import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { commissionAdjustmentSchema } from "@/lib/validators/commission";
import { requireRole } from "@/services/auth-context.service";
import { recordCommissionAdjustmentByAdmin } from "@/services/commission.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = commissionAdjustmentSchema.parse(body);
    const result = await recordCommissionAdjustmentByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
