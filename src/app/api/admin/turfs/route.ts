import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { adminCreateTurfSchema } from "@/lib/validators/admin";
import {
  createTurfByAdmin,
  listTurfsForAdmin,
} from "@/services/admin-turfs.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const sp = request.nextUrl.searchParams;
    const turfs = await listTurfsForAdmin({
      status: sp.get("status") ?? undefined,
      search: sp.get("q") ?? undefined,
    });
    return NextResponse.json(
      { data: { items: turfs } },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = adminCreateTurfSchema.parse(body);
    const created = await createTurfByAdmin(parsed);
    return NextResponse.json(
      { data: created },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
