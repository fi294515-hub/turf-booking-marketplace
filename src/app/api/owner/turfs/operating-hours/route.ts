import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { saveOperatingHoursSchema } from "@/lib/validators/owner";
import { saveOwnerOperatingHours } from "@/services/owner-turfs.service";

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = saveOperatingHoursSchema.parse(body);
    const result = await saveOwnerOperatingHours(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
