import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { adminResolveDisputeSchema } from "@/lib/validators/experience";
import { requireRole } from "@/services/auth-context.service";
import { resolveDisputeAsAdmin } from "@/services/disputes-refunds.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = adminResolveDisputeSchema.parse(body);
    const result = await resolveDisputeAsAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
