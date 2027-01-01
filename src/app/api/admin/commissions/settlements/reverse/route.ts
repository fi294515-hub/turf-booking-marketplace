import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { adminReverseSettlementSchema } from "@/lib/validators/commission";
import { requireRecentAdminAuth } from "@/services/auth-context.service";
import { reverseCommissionSettlementByAdmin } from "@/services/commission.service";

export async function POST(request: NextRequest) {
  try {
    await requireRecentAdminAuth();
    const body = await request.json();
    const parsed = adminReverseSettlementSchema.parse(body);
    const result = await reverseCommissionSettlementByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
