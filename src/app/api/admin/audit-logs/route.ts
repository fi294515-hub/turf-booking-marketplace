import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { listAuditLogsForAdmin } from "@/services/admin-overview.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const sp = request.nextUrl.searchParams;
    const result = await listAuditLogsForAdmin({
      entityType: sp.get("entityType") ?? undefined,
      page: sp.get("page") ? Number(sp.get("page")) : 1,
      pageSize: sp.get("pageSize") ? Number(sp.get("pageSize")) : 25,
    });
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
