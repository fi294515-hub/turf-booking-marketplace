import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { createBookingSchema } from "@/lib/validators/booking";
import { requireRole } from "@/services/auth-context.service";
import {
  createCustomerBookingRequest,
  listAllBookingsForAdmin,
  listCustomerBookings,
  listOwnerBookings,
} from "@/services/booking.service";

export async function GET() {
  await connection();
  try {
    const user = await requireRole(["customer", "owner", "admin"]);
    if (user.role === "admin") {
      const adminPage = await listAllBookingsForAdmin();
      return NextResponse.json(
        { data: adminPage },
        { status: 200, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const items =
      user.role === "owner"
        ? await listOwnerBookings()
        : await listCustomerBookings();

    return NextResponse.json(
      { data: { items } },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const customer = await requireRole(["customer"]);
    // 5 attempts / minute / user (+ CGNAT-safe IP ceiling)
    await Promise.all([
      enforceDistributedRateLimit(request, {
        namespace: "bookings:create:user",
        limit: 5,
        windowMs: 60_000,
        subjectKey: customer.id,
        scope: "subject",
      }),
      enforceDistributedRateLimit(request, {
        namespace: "bookings:create:ip",
        limit: 20,
        windowMs: 60_000,
        scope: "ip",
      }),
    ]);
    const body = await request.json();
    const parsed = createBookingSchema.parse(body);
    const result = await createCustomerBookingRequest(parsed);

    return NextResponse.json(
      { data: result },
      {
        status: result.wasIdempotentReplay ? 200 : 201,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
