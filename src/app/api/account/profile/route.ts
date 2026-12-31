import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { updateCustomerProfileSchema } from "@/lib/validators/experience";
import { requireRole } from "@/services/auth-context.service";
import { updateCustomerProfile } from "@/services/customer-account.service";

export async function PATCH(request: NextRequest) {
  try {
    await requireRole(["customer", "admin"]);
    const body = await request.json();
    const parsed = updateCustomerProfileSchema.parse(body);
    const result = await updateCustomerProfile(parsed);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
