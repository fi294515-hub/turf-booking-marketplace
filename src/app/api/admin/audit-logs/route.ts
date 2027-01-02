import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { paginationQuerySchema } from "@/lib/validators/common";
import { listAuditLogsForAdmin } from "@/services/admin-overview.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const sp = request.nextUrl.searchParams;
    const pagination = paginationQuerySchema.parse({
      page: sp.get("page") ?? undefined,
      pageSize: sp.get("pageSize") ?? 25,
    });
    const result = await listAuditLogsForAdmin({
      entityType: sp.get("entityType") ?? undefined,
      page: pagination.page,
      pageSize: pagination.pageSize,
    });
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
