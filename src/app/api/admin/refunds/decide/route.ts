import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { adminDecideRefundSchema } from "@/lib/validators/experience";
import { requireRole } from "@/services/auth-context.service";
import { decideRefundRequestAsAdmin } from "@/services/disputes-refunds.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = adminDecideRefundSchema.parse(body);
    const result = await decideRefundRequestAsAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
