import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { verifyOwnerSchema } from "@/lib/validators/admin";
import { verifyOwnerByAdmin } from "@/services/admin-owners.service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = verifyOwnerSchema.parse(body);
    const result = await verifyOwnerByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
