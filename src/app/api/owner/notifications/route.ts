import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { toErrorResponse } from "@/lib/errors";
import { uuidSchema } from "@/lib/validators/common";
import {
  listOwnerNotifications,
  markOwnerNotificationRead,
} from "@/services/owner-dashboard.service";

const markReadSchema = z.object({
  notificationId: uuidSchema.optional(),
});

export async function GET() {
  await connection();
  try {
    const items = await listOwnerNotifications();
    return NextResponse.json(
      { data: { items } },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = markReadSchema.parse(body);
    const result = await markOwnerNotificationRead(parsed.notificationId);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
