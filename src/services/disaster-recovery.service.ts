import "server-only";

import { createHash } from "crypto";

import { ValidationError, mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getDhakaDateKey } from "@/lib/utils/datetime";
import { recordAuditLog } from "@/services/audit.service";
import {
  requireRecentAdminAuth,
  requireRole,
} from "@/services/auth-context.service";

export const DR_TARGET_RPO_MINUTES = 15;
export const DR_TARGET_RTO_MINUTES = 240; // 4 hours
const DR_DRILL_VALIDITY_DAYS = 90;
const ARCHIVE_FRESHNESS_HOURS = 36;

export interface DrVerificationLogItem {
  id: string;
  recordType: "financial_export_snapshot" | "restore_drill" | "backup_health_check";
  storagePath: string | null;
  sha256Checksum: string | null;
  rowCounts: Record<string, number>;
  measuredRpoMinutes: number | null;
  measuredRtoMinutes: number | null;
  targetRpoMinutes: number;
  targetRtoMinutes: number;
  restoredToTarget: string | null;
  financialReconciliationVerified: boolean;
  storageRecoveryVerified: boolean;
  passed: boolean;
  notes: string | null;
  createdAt: string;
}

export interface DisasterRecoveryStatus {
  targetRpoMinutes: number;
  targetRtoMinutes: number;
  targetsProvenByRecentDrill: boolean;
  archiveStatus: "healthy" | "stale" | "never_run";
  lastFinancialArchive: DrVerificationLogItem | null;
  lastRestoreDrill: DrVerificationLogItem | null;
  recentLogs: DrVerificationLogItem[];
}

export async function runFinancialArchiveSnapshot(options?: {
  actorId?: string;
  notes?: string;
}) {
  const adminClient = createSupabaseAdminClient();
  const dhakaDate = getDhakaDateKey();
  const timestampSlug = new Date().toISOString().replace(/[:.]/g, "-");

  const [
    ledgerRes,
    paymentsRes,
    statementsRes,
    custPayRes,
    bookingsRes,
    auditRes,
    summaryRes,
  ] = await Promise.all([
    adminClient.from("commission_ledger").select("*").order("created_at", { ascending: true }).limit(10000),
    adminClient.from("commission_payments").select("*").order("created_at", { ascending: true }).limit(5000),
    adminClient.from("commission_statements").select("*").order("statement_month", { ascending: true }).limit(5000),
    adminClient.from("customer_payments").select("*").order("created_at", { ascending: true }).limit(10000),
    adminClient
      .from("bookings")
      .select(
        "id, booking_reference, turf_id, owner_id, customer_id, session_date, slot_start, slot_end, status, payment_status, price_snapshot_bdt, commission_rate_snapshot, commission_amount_bdt, owner_payout_bdt, created_at, confirmed_at, completed_at, cancelled_at",
      )
      .order("created_at", { ascending: true })
      .limit(10000),
    adminClient.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(5000),
    adminClient.rpc("engine_commission_dashboard_summary", {}),
  ]);

  if (ledgerRes.error) throw mapPostgresError(ledgerRes.error);
  if (paymentsRes.error) throw mapPostgresError(paymentsRes.error);
  if (statementsRes.error) throw mapPostgresError(statementsRes.error);
  if (custPayRes.error) throw mapPostgresError(custPayRes.error);
  if (bookingsRes.error) throw mapPostgresError(bookingsRes.error);
  if (auditRes.error) throw mapPostgresError(auditRes.error);
  if (summaryRes.error) throw mapPostgresError(summaryRes.error);

  const summary = summaryRes.data as {
    totals?: { reconciled?: boolean; discrepancyPaisa?: number };
  } | null;
  const reconciled = Boolean(summary?.totals?.reconciled !== false);

  const rowCounts: Record<string, number> = {
    commission_ledger: ledgerRes.data?.length ?? 0,
    commission_payments: paymentsRes.data?.length ?? 0,
    commission_statements: statementsRes.data?.length ?? 0,
    customer_payments: custPayRes.data?.length ?? 0,
    bookings: bookingsRes.data?.length ?? 0,
    audit_logs: auditRes.data?.length ?? 0,
  };

  const snapshotPayload = {
    schemaVersion: "1.0",
    exportedAtUtc: new Date().toISOString(),
    dhakaBusinessDate: dhakaDate,
    reconciliation: summary?.totals ?? null,
    rowCounts,
    data: {
      commission_ledger: ledgerRes.data ?? [],
      commission_payments: paymentsRes.data ?? [],
      commission_statements: statementsRes.data ?? [],
      customer_payments: custPayRes.data ?? [],
      bookings: bookingsRes.data ?? [],
      audit_logs: auditRes.data ?? [],
    },
  };

  const jsonBuffer = Buffer.from(JSON.stringify(snapshotPayload), "utf8");
  const sha256 = createHash("sha256").update(jsonBuffer).digest("hex");
  const storagePath = `daily/${dhakaDate}/financial-snapshot-${timestampSlug}.json`;

  const { error: uploadErr } = await adminClient.storage
    .from("financial-archives")
    .upload(storagePath, jsonBuffer, {
      contentType: "application/json",
      upsert: false,
    });

  if (uploadErr) {
    throw new ValidationError(
      `Failed to store financial archive snapshot: ${uploadErr.message}`,
    );
  }

  const { data: logRow, error: logErr } = await adminClient
    .from("dr_verification_logs")
    .insert({
      record_type: "financial_export_snapshot",
      storage_path: storagePath,
      sha256_checksum: sha256,
      row_counts: rowCounts,
      target_rpo_minutes: DR_TARGET_RPO_MINUTES,
      target_rto_minutes: DR_TARGET_RTO_MINUTES,
      financial_reconciliation_verified: reconciled,
      storage_recovery_verified: true,
      passed: reconciled,
      conducted_by: options?.actorId ?? null,
      notes:
        options?.notes ??
        `Automated checksummed financial export snapshot archived (${dhakaDate}).`,
    })
    .select("id, created_at")
    .single();

  if (logErr) throw mapPostgresError(logErr);

  if (options?.actorId) {
    await recordAuditLog({
      actorId: options.actorId,
      actorRole: "admin",
      action: "dr.financial_archive_created",
      entityType: "dr_verification_logs",
      entityId: logRow.id,
      afterState: { storagePath, sha256, rowCounts, reconciled },
      reason: "Administrator triggered checksummed financial archive export",
    });
  }

  return {
    logId: logRow.id,
    storagePath,
    sha256Checksum: sha256,
    rowCounts,
    reconciled,
    createdAt: logRow.created_at,
  };
}

export async function recordRestorationDrillByAdmin(input: {
  measuredRpoMinutes: number;
  measuredRtoMinutes: number;
  restoredToTarget: string;
  financialReconciliationVerified: boolean;
  storageRecoveryVerified: boolean;
  notes: string;
}) {
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const meetsTargets =
    input.measuredRpoMinutes <= DR_TARGET_RPO_MINUTES &&
    input.measuredRtoMinutes <= DR_TARGET_RTO_MINUTES &&
    input.financialReconciliationVerified &&
    input.storageRecoveryVerified;

  const { data: row, error } = await adminClient
    .from("dr_verification_logs")
    .insert({
      record_type: "restore_drill",
      measured_rpo_minutes: input.measuredRpoMinutes,
      measured_rto_minutes: input.measuredRtoMinutes,
      target_rpo_minutes: DR_TARGET_RPO_MINUTES,
      target_rto_minutes: DR_TARGET_RTO_MINUTES,
      restored_to_target: input.restoredToTarget,
      financial_reconciliation_verified: input.financialReconciliationVerified,
      storage_recovery_verified: input.storageRecoveryVerified,
      passed: meetsTargets,
      conducted_by: admin.id,
      notes: input.notes,
    })
    .select("id, passed, created_at")
    .single();

  if (error) throw mapPostgresError(error);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "dr.restore_drill_logged",
    entityType: "dr_verification_logs",
    entityId: row.id,
    afterState: {
      measuredRpoMinutes: input.measuredRpoMinutes,
      measuredRtoMinutes: input.measuredRtoMinutes,
      restoredToTarget: input.restoredToTarget,
      passed: row.passed,
    },
    reason: input.notes,
  });

  return {
    logId: row.id,
    passed: row.passed,
    createdAt: row.created_at,
  };
}

export async function getDisasterRecoveryStatus(): Promise<DisasterRecoveryStatus> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient
    .from("dr_verification_logs")
    .select(
      "id, record_type, storage_path, sha256_checksum, row_counts, measured_rpo_minutes, measured_rto_minutes, target_rpo_minutes, target_rto_minutes, restored_to_target, financial_reconciliation_verified, storage_recovery_verified, passed, notes, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) throw mapPostgresError(error);

  const logs: DrVerificationLogItem[] = (data ?? []).map((row) => ({
    id: row.id,
    recordType: row.record_type as DrVerificationLogItem["recordType"],
    storagePath: row.storage_path,
    sha256Checksum: row.sha256_checksum,
    rowCounts: (row.row_counts as Record<string, number>) ?? {},
    measuredRpoMinutes: row.measured_rpo_minutes,
    measuredRtoMinutes: row.measured_rto_minutes,
    targetRpoMinutes: row.target_rpo_minutes,
    targetRtoMinutes: row.target_rto_minutes,
    restoredToTarget: row.restored_to_target,
    financialReconciliationVerified: Boolean(row.financial_reconciliation_verified),
    storageRecoveryVerified: Boolean(row.storage_recovery_verified),
    passed: Boolean(row.passed),
    notes: row.notes,
    createdAt: row.created_at,
  }));

  const lastFinancialArchive =
    logs.find((l) => l.recordType === "financial_export_snapshot") ?? null;
  const lastRestoreDrill =
    logs.find((l) => l.recordType === "restore_drill") ?? null;

  const nowMs = Date.now();
  let archiveStatus: DisasterRecoveryStatus["archiveStatus"] = "never_run";
  if (lastFinancialArchive) {
    const ageHours =
      (nowMs - new Date(lastFinancialArchive.createdAt).getTime()) / 3_600_000;
    archiveStatus = ageHours <= ARCHIVE_FRESHNESS_HOURS ? "healthy" : "stale";
  }

  const targetsProvenByRecentDrill = Boolean(
    lastRestoreDrill &&
      lastRestoreDrill.passed &&
      nowMs - new Date(lastRestoreDrill.createdAt).getTime() <=
        DR_DRILL_VALIDITY_DAYS * 86_400_000,
  );

  return {
    targetRpoMinutes: DR_TARGET_RPO_MINUTES,
    targetRtoMinutes: DR_TARGET_RTO_MINUTES,
    targetsProvenByRecentDrill,
    archiveStatus,
    lastFinancialArchive,
    lastRestoreDrill,
    recentLogs: logs,
  };
}
