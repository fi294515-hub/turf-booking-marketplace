import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { markNotificationsReadSchema } from "@/lib/validators/experience";
import { requireAuth } from "@/services/auth-context.service";
import {
  listUserNotifications,
  markUserNotificationsRead,
} from "@/services/notification.service";

export async function GET() {
  await connection();
  try {
    await requireAuth();
    const items = await listUserNotifications();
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
    await requireAuth();
    const body = await request.json();
    const parsed = markNotificationsReadSchema.parse(body);
    const result = await markUserNotificationsRead(parsed.notificationId);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
