import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { submitRefundRequestSchema } from "@/lib/validators/experience";
import { requireAuth, requireRole } from "@/services/auth-context.service";
import {
  listScopedRefundRequests,
  submitRefundRequestAsCustomer,
} from "@/services/disputes-refunds.service";

export async function GET() {
  await connection();
  try {
    await requireAuth();
    const items = await listScopedRefundRequests();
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
      namespace: "refunds:create",
      limit: 5,
      windowMs: 300_000,
    });
    await requireRole(["customer", "admin"]);
    const body = await request.json();
    const parsed = submitRefundRequestSchema.parse(body);
    const result = await submitRefundRequestAsCustomer(parsed);
    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
