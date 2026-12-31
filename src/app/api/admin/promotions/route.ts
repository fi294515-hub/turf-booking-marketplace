import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import {
  createPromotionByAdmin,
  createPromotionSchema,
  togglePromotionByAdmin,
  togglePromotionSchema,
} from "@/services/admin-communications.service";
import { requireRole } from "@/services/auth-context.service";

export async function POST(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const body = await request.json();
    const parsed = createPromotionSchema.parse(body);
    const result = await createPromotionByAdmin(parsed);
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
    const parsed = togglePromotionSchema.parse(body);
    const result = await togglePromotionByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
