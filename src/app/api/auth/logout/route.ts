import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { signOutCurrentUser } from "@/services/auth.service";

export async function POST() {
  try {
    await signOutCurrentUser();
    return NextResponse.json(
      { data: { signedOut: true } },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
