import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { openDisputeSchema } from "@/lib/validators/experience";
import { requireAuth, requireRole } from "@/services/auth-context.service";
import {
  listScopedDisputes,
  openDisputeAsCustomer,
} from "@/services/disputes-refunds.service";

export async function GET() {
  await connection();
  try {
    await requireAuth();
    const items = await listScopedDisputes();
    return NextResponse.json(
      { data: { items } },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "disputes:create",
      limit: 5,
      windowMs: 300_000,
    });
    await requireRole(["customer", "admin"]);
    const body = await request.json();
    const parsed = openDisputeSchema.parse(body);
    const result = await openDisputeAsCustomer(parsed);
    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
