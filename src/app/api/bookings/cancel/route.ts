import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { customerCancelBookingSchema } from "@/lib/validators/booking";
import { requireRole } from "@/services/auth-context.service";
import { customerCancelBooking } from "@/services/booking.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["customer"]);
    const body = await request.json();
    const parsed = customerCancelBookingSchema.parse(body);
    const result = await customerCancelBooking(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
