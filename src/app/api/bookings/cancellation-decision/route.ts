import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { decideCancellationSchema } from "@/lib/validators/booking";
import { requireRole } from "@/services/auth-context.service";
import { decideCancellationRequest } from "@/services/booking.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["owner", "admin"]);
    const body = await request.json();
    const parsed = decideCancellationSchema.parse(body);
    const result = await decideCancellationRequest(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
