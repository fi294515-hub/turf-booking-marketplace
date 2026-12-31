import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { ownerRespondBookingSchema } from "@/lib/validators/booking";
import { requireRole } from "@/services/auth-context.service";
import { ownerRespondToBooking } from "@/services/booking.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["owner"]);
    const body = await request.json();
    const parsed = ownerRespondBookingSchema.parse(body);
    const result = await ownerRespondToBooking(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
