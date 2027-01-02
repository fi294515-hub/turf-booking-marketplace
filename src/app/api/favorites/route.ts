import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { favoriteToggleSchema } from "@/lib/validators/turf-discovery";
import { requireRole } from "@/services/auth-context.service";
import {
  addFavoriteTurf,
  getCustomerFavoriteTurfs,
  removeFavoriteTurf,
} from "@/services/favorites.service";

export async function GET() {
  await connection();

  try {
    const items = await getCustomerFavoriteTurfs();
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
    await requireRole(["customer"]);
    const body = await request.json();
    const { turfId } = favoriteToggleSchema.parse(body);
    const result = await addFavoriteTurf(turfId);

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
    await requireRole(["customer"]);
    const body = await request.json();
    const { turfId } = favoriteToggleSchema.parse(body);
    const result = await removeFavoriteTurf(turfId);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
