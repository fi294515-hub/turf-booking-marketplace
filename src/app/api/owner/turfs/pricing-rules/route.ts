import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { toErrorResponse } from "@/lib/errors";
import { uuidSchema } from "@/lib/validators/common";
import { createPricingRuleSchema } from "@/lib/validators/owner";
import {
  createOwnerPricingRule,
  deleteOwnerPricingRule,
} from "@/services/owner-turfs.service";

const deletePricingRuleSchema = z.object({
  turfId: uuidSchema,
  ruleId: uuidSchema,
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createPricingRuleSchema.parse(body);
    const result = await createOwnerPricingRule(parsed);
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
    const body = await request.json();
    const parsed = deletePricingRuleSchema.parse(body);
    const result = await deleteOwnerPricingRule(parsed.turfId, parsed.ruleId);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
