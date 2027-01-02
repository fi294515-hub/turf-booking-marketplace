import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { toErrorResponse } from "@/lib/errors";
import {
  requireRecentAdminAuth,
  requireRole,
} from "@/services/auth-context.service";
import {
  getDisasterRecoveryStatus,
  recordRestorationDrillByAdmin,
  runFinancialArchiveSnapshot,
} from "@/services/disaster-recovery.service";

const drPostSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("run_financial_archive"),
    notes: z.string().trim().max(400).optional(),
  }),
  z.object({
    action: z.literal("log_restore_drill"),
    measuredRpoMinutes: z.coerce.number().int().min(0).max(10080),
    measuredRtoMinutes: z.coerce.number().int().min(0).max(10080),
    restoredToTarget: z.string().trim().min(3).max(160),
    financialReconciliationVerified: z.boolean(),
    storageRecoveryVerified: z.boolean(),
    notes: z.string().trim().min(10).max(1000),
  }),
]);

export async function GET() {
  await connection();
  try {
    await requireRole(["admin"]);
    const status = await getDisasterRecoveryStatus();
    return NextResponse.json(
      { data: status },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireRecentAdminAuth();
    const body = await request.json();
    const parsed = drPostSchema.parse(body);

    if (parsed.action === "run_financial_archive") {
      const result = await runFinancialArchiveSnapshot({
        actorId: admin.id,
        notes: parsed.notes,
      });
      return NextResponse.json(
        { data: result },
        { status: 201, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const result = await recordRestorationDrillByAdmin({
      measuredRpoMinutes: parsed.measuredRpoMinutes,
      measuredRtoMinutes: parsed.measuredRtoMinutes,
      restoredToTarget: parsed.restoredToTarget,
      financialReconciliationVerified: parsed.financialReconciliationVerified,
      storageRecoveryVerified: parsed.storageRecoveryVerified,
      notes: parsed.notes,
    });

    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
