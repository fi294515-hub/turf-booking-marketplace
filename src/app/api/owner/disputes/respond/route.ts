import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { ownerRespondDisputeSchema } from "@/lib/validators/experience";
import { requireRole } from "@/services/auth-context.service";
import { respondToDisputeAsOwner } from "@/services/disputes-refunds.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["owner"]);
    const body = await request.json();
    const parsed = ownerRespondDisputeSchema.parse(body);
    const result = await respondToDisputeAsOwner(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
