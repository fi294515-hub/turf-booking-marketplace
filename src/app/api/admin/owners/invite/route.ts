import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { inviteOwnerSchema } from "@/lib/validators/auth";
import { inviteOwnerAccount } from "@/services/auth.service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = inviteOwnerSchema.parse(body);
    const result = await inviteOwnerAccount(parsed);

    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
