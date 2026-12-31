import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { analyticsQuerySchema } from "@/lib/validators/analytics";
import { getAdminAnalyticsReport } from "@/services/admin-analytics.service";
import { requireRole } from "@/services/auth-context.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    await requireRole(["admin"]);
    const sp = request.nextUrl.searchParams;
    const parsed = analyticsQuerySchema.parse({
      preset: sp.get("preset") ?? undefined,
      basis: sp.get("basis") ?? undefined,
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
    });

    const report = await getAdminAnalyticsReport(parsed);

    return NextResponse.json(
      { data: report },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
