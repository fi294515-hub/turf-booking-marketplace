import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { suspendUserSchema } from "@/lib/validators/auth";
import { setUserSuspensionStatus } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = suspendUserSchema.parse(body);
    const result = await setUserSuspensionStatus(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
