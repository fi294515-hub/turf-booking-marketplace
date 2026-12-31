import { connection, NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { listScopedPayments } from "@/services/payment.service";

export async function GET() {
  await connection();
  try {
    const items = await listScopedPayments();
    return NextResponse.json(
      { data: { items } },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
