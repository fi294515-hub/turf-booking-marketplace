import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { updateOwnerCommissionRateSchema } from "@/lib/validators/commission";
import { requireRole } from "@/services/auth-context.service";
import { updateOwnerCommissionRateByAdmin } from "@/services/commission.service";

export async function PATCH(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = updateOwnerCommissionRateSchema.parse(body);
    const result = await updateOwnerCommissionRateByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
