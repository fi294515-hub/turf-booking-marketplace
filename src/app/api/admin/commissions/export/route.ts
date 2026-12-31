import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { exportAdminCommissionsCsv } from "@/services/commission.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const type =
      request.nextUrl.searchParams.get("type") === "ledger"
        ? "ledger"
        : "summary";
    const { filename, csv } = await exportAdminCommissionsCsv(type);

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
