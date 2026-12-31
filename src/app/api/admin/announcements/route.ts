import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import {
  createAnnouncementByAdmin,
  createAnnouncementSchema,
  toggleAnnouncementByAdmin,
  toggleAnnouncementSchema,
} from "@/services/admin-communications.service";
import { requireRole } from "@/services/auth-context.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = createAnnouncementSchema.parse(body);
    const result = await createAnnouncementByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = toggleAnnouncementSchema.parse(body);
    const result = await toggleAnnouncementByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
