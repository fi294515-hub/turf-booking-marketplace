import { timingSafeEqual } from "crypto";
import { NextResponse, type NextRequest } from "next/server";

import { UnauthorizedError, toErrorResponse } from "@/lib/errors";
import { runBookingExpirationSweep } from "@/services/booking.service";

function matchesBearerSecret(authHeader: string, secret: string | undefined): boolean {
  const clean = secret?.trim();
  if (!clean || clean.length < 16) return false;

  const expectedHeader = `Bearer ${clean}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expectedHeader);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isAuthorizedScheduleRequest(request: NextRequest): boolean {
  const authHeader = request.headers.get("authorization") ?? "";
  if (!authHeader) return false;
  // Accept Vercel Schedules' CRON_SECRET as well as optional SCHEDULE_SECRET
  return (
    matchesBearerSecret(authHeader, process.env.CRON_SECRET) ||
    matchesBearerSecret(authHeader, process.env.SCHEDULE_SECRET)
  );
}

export async function POST(request: NextRequest) {
  try {
    if (!isAuthorizedScheduleRequest(request)) {
      throw new UnauthorizedError("Invalid schedule authorization token.");
    }

    const result = await runBookingExpirationSweep();
    return NextResponse.json(
      {
        data: {
          expiredCount: result.expiredCount,
          executedAtUtc: new Date().toISOString(),
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
