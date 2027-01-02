import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { toErrorResponse } from "@/lib/errors";
import { uuidSchema } from "@/lib/validators/common";
import { createBlockedPeriodSchema } from "@/lib/validators/owner";
import { requireRole } from "@/services/auth-context.service";
import {
  createOwnerBlockedPeriod,
  deleteOwnerBlockedPeriod,
} from "@/services/owner-turfs.service";

const deleteBlockedPeriodSchema = z.object({
  turfId: uuidSchema,
  periodId: uuidSchema,
});

export async function POST(request: NextRequest) {
  try {
    await requireRole(["owner"]);
    const body = await request.json();
    const parsed = createBlockedPeriodSchema.parse(body);
    const result = await createOwnerBlockedPeriod(parsed);
    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await requireRole(["owner"]);
    const body = await request.json();
    const parsed = deleteBlockedPeriodSchema.parse(body);
    const result = await deleteOwnerBlockedPeriod(
      parsed.turfId,
      parsed.periodId,
    );
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
