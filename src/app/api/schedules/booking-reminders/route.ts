import { timingSafeEqual } from "crypto";
import { NextResponse, type NextRequest } from "next/server";

import { UnauthorizedError, toErrorResponse } from "@/lib/errors";
import { runUpcomingBookingReminders } from "@/services/notification.service";

function isAuthorizedScheduleRequest(request: NextRequest): boolean {
  const expectedSecret =
    process.env.SCHEDULE_SECRET?.trim() || process.env.CRON_SECRET?.trim();
  if (!expectedSecret || expectedSecret.length < 16) {
    return false;
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const expectedHeader = `Bearer ${expectedSecret}`;

  const a = Buffer.from(authHeader);
  const b = Buffer.from(expectedHeader);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  try {
    if (!isAuthorizedScheduleRequest(request)) {
      throw new UnauthorizedError("Invalid schedule authorization token.");
    }

    const result = await runUpcomingBookingReminders(120);
    return NextResponse.json(
      {
        data: {
          remindersCreated: result.remindersCreated,
          externalDispatches: result.externalDispatches,
          executedAtUtc: new Date().toISOString(),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
