import "server-only";

import { NotFoundError, mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recordAuditLog } from "@/services/audit.service";
import { requireRole } from "@/services/auth-context.service";

export interface OwnerIntegrityRow {
  ownerId: string;
  businessName: string;
  ownerName: string;
  verificationStatus: string;
  agreementSigned: boolean;
  totalRequests: number;
  confirmedOrCompleted: number;
  rejectedCount: number;
  cancelledCount: number;
  noShowCount: number;
  rejectionRatePct: number;
  cancellationRatePct: number;
  rejectThenBlockCount: number;
  cancelThenBlockCount: number;
  offPlatformReports: number;
  openSignalsCount: number;
  repeatCancelledPairs: number;
  riskLevel: "normal" | "watch" | "high";
}

export interface CollusionSignalItem {
  id: string;
  ownerId: string;
  businessName: string;
  turfName: string | null;
  signalType:
    | "reject_then_block"
    | "cancel_then_block"
    | "high_rejection_rate"
    | "repeat_pair_cancellations"
    | "off_platform_solicitation_report";
  severity: "medium" | "high";
  status: "open" | "reviewing" | "dismissed" | "actioned";
  details: Record<string, unknown>;
  createdAt: string;
}

export interface OwnerIntegrityReport {
  lookbackDays: number;
  owners: OwnerIntegrityRow[];
  recentSignals: CollusionSignalItem[];
}

export async function getAdminOwnerIntegrityReport(
  days = 30,
): Promise<OwnerIntegrityReport> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_admin_owner_integrity_report",
    { p_days: days },
  );

  if (error) throw mapPostgresError(error);

  const payload = (data ?? {}) as unknown as OwnerIntegrityReport;
  return {
    lookbackDays: Number(payload.lookbackDays ?? days),
    owners: Array.isArray(payload.owners) ? payload.owners : [],
    recentSignals: Array.isArray(payload.recentSignals)
      ? payload.recentSignals
      : [],
  };
}

export async function reviewCollusionSignalByAdmin(input: {
  signalId: string;
  status: "reviewing" | "dismissed" | "actioned";
  notes: string;
}) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data: existing, error: fetchErr } = await adminClient
    .from("collusion_signals")
    .select("id, owner_id, signal_type, status")
    .eq("id", input.signalId)
    .maybeSingle();

  if (fetchErr) throw mapPostgresError(fetchErr);
  if (!existing) throw new NotFoundError("Integrity signal not found.");

  const { error: updateErr } = await adminClient
    .from("collusion_signals")
    .update({
      status: input.status,
      reviewed_by: admin.id,
      reviewed_at: new Date().toISOString(),
      review_notes: input.notes,
    })
    .eq("id", input.signalId);

  if (updateErr) throw mapPostgresError(updateErr);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: `integrity.signal_${input.status}`,
    entityType: "collusion_signals",
    entityId: input.signalId,
    beforeState: { status: existing.status },
    afterState: {
      status: input.status,
      ownerId: existing.owner_id,
      signalType: existing.signal_type,
    },
    reason: input.notes,
  });

  return { signalId: input.signalId, status: input.status };
}
