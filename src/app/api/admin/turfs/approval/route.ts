import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { turfApprovalActionSchema } from "@/lib/validators/admin";
import { transitionTurfApprovalByAdmin } from "@/services/admin-turfs.service";
import { requireRole } from "@/services/auth-context.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = turfApprovalActionSchema.parse(body);
    const result = await transitionTurfApprovalByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
