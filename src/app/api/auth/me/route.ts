import { connection, NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { getCurrentUserContext } from "@/services/auth-context.service";

export async function GET() {
  await connection();

  try {
    const user = await getCurrentUserContext();
    return NextResponse.json(
      { data: { user } },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
