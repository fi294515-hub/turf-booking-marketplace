import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { ownerUpdateTurfSchema } from "@/lib/validators/owner";
import {
  listOwnerAssignedTurfs,
  updateOwnerTurf,
} from "@/services/owner-turfs.service";

export async function GET() {
  await connection();
  try {
    const items = await listOwnerAssignedTurfs();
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
    const parsed = ownerUpdateTurfSchema.parse(body);
    const result = await updateOwnerTurf(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
