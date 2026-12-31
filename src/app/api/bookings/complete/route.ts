import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { completeBookingSchema } from "@/lib/validators/booking";
import { requireRole } from "@/services/auth-context.service";
import { markBookingCompleted } from "@/services/booking.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["owner", "admin"]);
    const body = await request.json();
    const parsed = completeBookingSchema.parse(body);
    const result = await markBookingCompleted(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
