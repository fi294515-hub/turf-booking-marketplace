import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { toErrorResponse } from "@/lib/errors";
import { uuidSchema } from "@/lib/validators/common";
import { requireRole } from "@/services/auth-context.service";
import { markBookingNoShow } from "@/services/booking.service";

const noShowSchema = z.object({
  bookingId: uuidSchema,
  reason: z.string().trim().min(5).max(300).optional(),
});

export async function POST(request: NextRequest) {
  try {
    await requireRole(["owner", "admin"]);
    const body = await request.json();
    const parsed = noShowSchema.parse(body);
    const result = await markBookingNoShow(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
