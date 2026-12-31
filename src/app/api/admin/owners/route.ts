import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { updateOwnerProfileSchema } from "@/lib/validators/admin";
import {
  listOwnersForAdmin,
  updateOwnerProfileByAdmin,
} from "@/services/admin-owners.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const sp = request.nextUrl.searchParams;
    const owners = await listOwnersForAdmin({
      verificationStatus: sp.get("verificationStatus") ?? undefined,
      search: sp.get("q") ?? undefined,
    });
    return NextResponse.json(
      { data: { items: owners } },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = updateOwnerProfileSchema.parse(body);
    const result = await updateOwnerProfileByAdmin(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
