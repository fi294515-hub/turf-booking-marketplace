import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import {
  createAdminApprovalSchema,
  decideAdminApprovalSchema,
} from "@/lib/validators/admin-security";
import {
  createAdminApprovalRequest,
  decideAdminApprovalRequest,
  getAdminSecurityDashboardData,
} from "@/services/admin-security.service";

export async function GET() {
  await connection();
  try {
    const data = await getAdminSecurityDashboardData();
    return NextResponse.json(
      { data },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "admin:security:approvals:create",
      limit: 15,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = createAdminApprovalSchema.parse(body);
    const result = await createAdminApprovalRequest(parsed);

    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "admin:security:approvals:decide",
      limit: 20,
      windowMs: 60_000,
    });
    const body = await request.json();
    const parsed = decideAdminApprovalSchema.parse(body);
    const result = await decideAdminApprovalRequest(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
