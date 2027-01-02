import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { reviewCollusionSignalSchema } from "@/lib/validators/admin";
import { requireRole } from "@/services/auth-context.service";
import {
  getAdminOwnerIntegrityReport,
  reviewCollusionSignalByAdmin,
} from "@/services/integrity.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    await requireRole(["admin"]);
    const daysParam = Number(request.nextUrl.searchParams.get("days") ?? "30");
    const days = Number.isFinite(daysParam)
      ? Math.max(1, Math.min(365, Math.trunc(daysParam)))
      : 30;
    const report = await getAdminOwnerIntegrityReport(days);
    return NextResponse.json(
      { data: report },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = reviewCollusionSignalSchema.parse(body);
    const result = await reviewCollusionSignalByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
