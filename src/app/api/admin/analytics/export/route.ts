import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { analyticsExportQuerySchema } from "@/lib/validators/analytics";
import { exportAdminAnalyticsCsv } from "@/services/admin-analytics.service";
import { requireRole } from "@/services/auth-context.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    await requireRole(["admin"]);
    const sp = request.nextUrl.searchParams;
    const parsed = analyticsExportQuerySchema.parse({
      preset: sp.get("preset") ?? undefined,
      basis: sp.get("basis") ?? undefined,
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      section: sp.get("section") ?? undefined,
    });

    const { filename, csv } = await exportAdminAnalyticsCsv(
      {
        preset: parsed.preset,
        basis: parsed.basis,
        from: parsed.from,
        to: parsed.to,
      },
      parsed.section,
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
