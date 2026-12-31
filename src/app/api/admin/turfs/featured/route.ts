import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { toggleTurfFeaturedSchema } from "@/lib/validators/admin";
import { toggleTurfFeaturedByAdmin } from "@/services/admin-turfs.service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = toggleTurfFeaturedSchema.parse(body);
    const result = await toggleTurfFeaturedByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
