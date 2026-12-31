import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { generateStatementsSchema } from "@/lib/validators/commission";
import { requireRole } from "@/services/auth-context.service";
import { generateMonthlyStatementsByAdmin } from "@/services/commission.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = generateStatementsSchema.parse(body);
    const result = await generateMonthlyStatementsByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
