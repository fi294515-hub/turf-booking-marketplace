import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { reassignTurfOwnerSchema } from "@/lib/validators/admin";
import { reassignTurfOwnerByAdmin } from "@/services/admin-turfs.service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = reassignTurfOwnerSchema.parse(body);
    const result = await reassignTurfOwnerByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
