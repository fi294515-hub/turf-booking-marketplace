import "server-only";

import { NotFoundError, mapPostgresError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildCsvDocument } from "@/lib/utils/csv";
import { parseNumericStringToPaisa } from "@/lib/utils/currency";
import { getDhakaDateKey } from "@/lib/utils/datetime";
import type {
  AdminConfirmSettlementInput,
  AdminReverseSettlementInput,
  CommissionAccountingPolicy,
  CommissionAdjustmentInput,
  GenerateStatementsInput,
  OwnerSubmitSettlementInput,
  UpdateOwnerCommissionRateInput,
} from "@/lib/validators/commission";
import { recordAuditLog } from "@/services/audit.service";
import {
  requireRecentAdminAuth,
  requireRole,
} from "@/services/auth-context.service";
import { notifyUserExternally } from "@/services/notification.service";
import type { CommissionEntryType, PaymentMethod } from "@/types/domain";

export interface CommissionLedgerItem {
  id: string;
  bookingId: string | null;
  bookingReference: string | null;
  commissionPaymentId: string | null;
  sourceEvent: string | null;
  idempotencyKey: string | null;
  ownerId: string;
  ownerName: string;
  entryType: CommissionEntryType;
  eligibleBookingAmountBdt: number;
  commissionRate: number;
  commissionAmountBdt: number;
  reason: string | null;
  settlementReference: string | null;
  createdAt: string;
}

export interface CommissionStatementItem {
  id: string;
  ownerId: string;
  ownerName: string;
  statementMonth: string;
  totalEligibleBookingsBdt: number;
  totalCommissionBdt: number;
  totalAdjustmentsBdt: number;
  totalSettledBdt: number;
  outstandingBdt: number;
  status: string;
  issuedAt: string | null;
  dueAt: string | null;
}

export interface CommissionSettlementPaymentItem {
  id: string;
  ownerId: string;
  ownerName: string;
  statementId: string | null;
  amountBdt: number;
  paymentMethod: PaymentMethod;
  transactionReference: string | null;
  status: string;
  notes: string | null;
  createdAt: string;
  confirmedAt: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
}

export interface OwnerCommissionSummaryRow {
  ownerId: string;
  ownerName: string;
  businessName: string;
  customCommissionRate: number | null;
  customCommissionEffectiveFrom: string | null;
  eligibleBookingsPaisa: number;
  generatedPaisa: number;
  adjustmentsPaisa: number;
  settledPaisa: number;
  outstandingPaisa: number;
  creditBalancePaisa: number;
  reconciled: boolean;
}

export interface CommissionReconciliationStatus {
  reconciled: boolean;
  formulaNetPaisa: number;
  ledgerNetPaisa: number;
  discrepancyPaisa: number;
  creditBalancePaisa: number;
}

const DEFAULT_ACCOUNTING_POLICY: CommissionAccountingPolicy = {
  accrualTrigger: "payment_verified",
  reverseOnCancellation: true,
  reverseOnRefundApproved: true,
  noShowCommissionRule: "keep_accrual",
  requireSessionEndForCompletion: true,
};

function toPaisa(val: number): number {
  return parseNumericStringToPaisa(Number(val).toFixed(2));
}

interface SqlCommissionSummaryPayload {
  totals: {
    totalGeneratedPaisa: number;
    generatedThisMonthPaisa: number;
    totalAdjustmentsPaisa: number;
    totalSettledPaisa: number;
    formulaNetPaisa: number;
    ledgerNetPaisa: number;
    discrepancyPaisa: number;
    reconciled: boolean;
    netOutstandingPaisa: number;
    creditBalancePaisa: number;
  };
  ownerSummaries: {
    ownerId: string;
    ownerName: string;
    businessName: string;
    customCommissionRate: number | null;
    customCommissionEffectiveFrom: string | null;
    eligibleBookingsPaisa: number;
    generatedPaisa: number;
    adjustmentsPaisa: number;
    settledPaisa: number;
    outstandingPaisa: number;
    creditBalancePaisa?: number;
    reconciled?: boolean;
  }[];
  accountingPolicy?: Partial<CommissionAccountingPolicy>;
}

export async function getOwnerCommissionDashboard(): Promise<{
  outstandingPaisa: number;
  generatedThisMonthPaisa: number;
  totalSettledPaisa: number;
  totalGeneratedPaisa: number;
  ledger: CommissionLedgerItem[];
  statements: CommissionStatementItem[];
  settlements: CommissionSettlementPaymentItem[];
}> {
  const owner = await requireRole(["owner"]);
  const supabase = await createSupabaseServerClient();

  const currentMonthPrefix = getDhakaDateKey().slice(0, 7); // YYYY-MM

  const [ledgerRes, stmtRes, payRes, rpcSummary] = await Promise.all([
    supabase
      .from("commission_ledger")
      .select(
        `
        id, booking_id, commission_payment_id, source_event, idempotency_key,
        owner_id, entry_type, eligible_booking_amount_bdt,
        commission_rate, commission_amount_bdt, reason, settlement_reference, created_at,
        booking:bookings!commission_ledger_booking_id_fkey ( booking_reference )
      `,
      )
      .eq("owner_id", owner.id)
      .order("created_at", { ascending: false })
      .limit(150),
    supabase
      .from("commission_statements")
      .select(
        "id, owner_id, statement_month, total_eligible_bookings_bdt, total_commission_bdt, total_adjustments_bdt, total_settled_bdt, outstanding_bdt, status, issued_at, due_at",
      )
      .eq("owner_id", owner.id)
      .order("statement_month", { ascending: false })
      .limit(24),
    supabase
      .from("commission_payments")
      .select(
        "id, owner_id, statement_id, amount_bdt, payment_method, transaction_reference, status, notes, created_at, confirmed_at, reversed_at, reversal_reason",
      )
      .eq("owner_id", owner.id)
      .order("created_at", { ascending: false })
      .limit(50),
    createSupabaseAdminClient().rpc("engine_commission_dashboard_summary", {
      p_owner_id: owner.id,
    }),
  ]);

  if (ledgerRes.error) throw mapPostgresError(ledgerRes.error);
  if (stmtRes.error) throw mapPostgresError(stmtRes.error);
  if (payRes.error) throw mapPostgresError(payRes.error);
  if (rpcSummary.error) throw mapPostgresError(rpcSummary.error);

  let totalGeneratedPaisa = 0;
  let generatedThisMonthPaisa = 0;
  let totalSettledPaisa = 0;
  let netPaisa = 0;

  const ledger: CommissionLedgerItem[] = (ledgerRes.data ?? []).map((row) => {
    const amtPaisa = toPaisa(Number(row.commission_amount_bdt));
    netPaisa += amtPaisa;

    if (row.entry_type === "accrual") {
      totalGeneratedPaisa += amtPaisa;
      if (getDhakaDateKey(row.created_at).startsWith(currentMonthPrefix)) {
        generatedThisMonthPaisa += amtPaisa;
      }
    } else if (row.entry_type === "settlement") {
      totalSettledPaisa += Math.abs(amtPaisa);
    }

    const bk = row.booking as unknown as { booking_reference: string } | null;

    return {
      id: row.id,
      bookingId: row.booking_id,
      bookingReference: bk?.booking_reference ?? null,
      commissionPaymentId: row.commission_payment_id,
      sourceEvent: row.source_event,
      idempotencyKey: row.idempotency_key,
      ownerId: row.owner_id,
      ownerName: owner.fullName,
      entryType: row.entry_type as CommissionEntryType,
      eligibleBookingAmountBdt: Number(row.eligible_booking_amount_bdt),
      commissionRate: Number(row.commission_rate),
      commissionAmountBdt: Number(row.commission_amount_bdt),
      reason: row.reason,
      settlementReference: row.settlement_reference,
      createdAt: row.created_at,
    };
  });

  // Prefer SQL-native totals from engine_commission_dashboard_summary (immune to 1,000-row cap)
  const sqlTotals = (rpcSummary.data as unknown as SqlCommissionSummaryPayload | null)
    ?.totals;
  if (sqlTotals) {
    totalGeneratedPaisa = Number(sqlTotals.totalGeneratedPaisa ?? 0);
    generatedThisMonthPaisa = Number(sqlTotals.generatedThisMonthPaisa ?? 0);
    totalSettledPaisa = Number(sqlTotals.totalSettledPaisa ?? 0);
    netPaisa = Number(sqlTotals.netOutstandingPaisa ?? 0);
  }

  const statements: CommissionStatementItem[] = (stmtRes.data ?? []).map((s) => ({
    id: s.id,
    ownerId: s.owner_id,
    ownerName: owner.fullName,
    statementMonth: s.statement_month,
    totalEligibleBookingsBdt: Number(s.total_eligible_bookings_bdt),
    totalCommissionBdt: Number(s.total_commission_bdt),
    totalAdjustmentsBdt: Number(s.total_adjustments_bdt),
    totalSettledBdt: Number(s.total_settled_bdt),
    outstandingBdt: Number(s.outstanding_bdt),
    status: s.status,
    issuedAt: s.issued_at,
    dueAt: s.due_at,
  }));

  const settlements: CommissionSettlementPaymentItem[] = (payRes.data ?? []).map(
    (p) => ({
      id: p.id,
      ownerId: p.owner_id,
      ownerName: owner.fullName,
      statementId: p.statement_id,
      amountBdt: Number(p.amount_bdt),
      paymentMethod: p.payment_method as PaymentMethod,
      transactionReference: p.transaction_reference,
      status: p.status,
      notes: p.notes,
      createdAt: p.created_at,
      confirmedAt: p.confirmed_at,
      reversedAt: p.reversed_at,
      reversalReason: p.reversal_reason,
    }),
  );

  return {
    outstandingPaisa: Math.max(0, netPaisa),
    generatedThisMonthPaisa,
    totalSettledPaisa,
    totalGeneratedPaisa,
    ledger: ledger.slice(0, 150),
    statements,
    settlements,
  };
}

export async function getAdminCommissionDashboard(): Promise<{
  totalGeneratedPaisa: number;
  totalAdjustmentsPaisa: number;
  totalSettledPaisa: number;
  totalOutstandingPaisa: number;
  reconciliation: CommissionReconciliationStatus;
  accountingPolicy: CommissionAccountingPolicy;
  ownerSummaries: OwnerCommissionSummaryRow[];
  statements: CommissionStatementItem[];
  settlements: CommissionSettlementPaymentItem[];
  ledger: CommissionLedgerItem[];
}> {
  await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const [rpcRes, ledgerRes, stmtRes, payRes] = await Promise.all([
    adminClient.rpc("engine_commission_dashboard_summary", {}),
    adminClient
      .from("commission_ledger")
      .select(
        `
        id, booking_id, commission_payment_id, source_event, idempotency_key,
        owner_id, entry_type, eligible_booking_amount_bdt,
        commission_rate, commission_amount_bdt, reason, settlement_reference, created_at,
        booking:bookings!commission_ledger_booking_id_fkey ( booking_reference )
      `,
      )
      .order("created_at", { ascending: false })
      .limit(300),
    adminClient
      .from("commission_statements")
      .select(
        "id, owner_id, statement_month, total_eligible_bookings_bdt, total_commission_bdt, total_adjustments_bdt, total_settled_bdt, outstanding_bdt, status, issued_at, due_at",
      )
      .order("statement_month", { ascending: false })
      .limit(100),
    adminClient
      .from("commission_payments")
      .select(
        "id, owner_id, statement_id, amount_bdt, payment_method, transaction_reference, status, notes, created_at, confirmed_at, reversed_at, reversal_reason",
      )
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (rpcRes.error) throw mapPostgresError(rpcRes.error);
  if (ledgerRes.error) throw mapPostgresError(ledgerRes.error);
  if (stmtRes.error) throw mapPostgresError(stmtRes.error);
  if (payRes.error) throw mapPostgresError(payRes.error);

  const sqlPayload = rpcRes.data as unknown as SqlCommissionSummaryPayload;
  const ownerSummaries: OwnerCommissionSummaryRow[] = (
    sqlPayload?.ownerSummaries ?? []
  ).map((o) => ({
    ownerId: o.ownerId,
    ownerName: o.ownerName,
    businessName: o.businessName,
    customCommissionRate:
      o.customCommissionRate !== null ? Number(o.customCommissionRate) : null,
    customCommissionEffectiveFrom: o.customCommissionEffectiveFrom,
    eligibleBookingsPaisa: Number(o.eligibleBookingsPaisa ?? 0),
    generatedPaisa: Number(o.generatedPaisa ?? 0),
    adjustmentsPaisa: Number(o.adjustmentsPaisa ?? 0),
    settledPaisa: Number(o.settledPaisa ?? 0),
    outstandingPaisa: Number(o.outstandingPaisa ?? 0),
    creditBalancePaisa: Number(o.creditBalancePaisa ?? 0),
    reconciled: o.reconciled !== false,
  }));

  const summaryMap = new Map<string, OwnerCommissionSummaryRow>(
    ownerSummaries.map((s) => [s.ownerId, s]),
  );

  const totalGeneratedPaisa = Number(sqlPayload?.totals?.totalGeneratedPaisa ?? 0);
  const totalAdjustmentsPaisa = Number(
    sqlPayload?.totals?.totalAdjustmentsPaisa ?? 0,
  );
  const totalSettledPaisa = Number(sqlPayload?.totals?.totalSettledPaisa ?? 0);
  // Authoritative server-side SQL ledger balance (never derived from client-side state)
  const totalOutstandingPaisa = Number(
    sqlPayload?.totals?.netOutstandingPaisa ?? 0,
  );
  const reconciliation: CommissionReconciliationStatus = {
    reconciled:
      sqlPayload?.totals?.reconciled !== false &&
      ownerSummaries.every((o) => o.reconciled),
    formulaNetPaisa: Number(sqlPayload?.totals?.formulaNetPaisa ?? 0),
    ledgerNetPaisa: Number(sqlPayload?.totals?.ledgerNetPaisa ?? 0),
    discrepancyPaisa: Number(sqlPayload?.totals?.discrepancyPaisa ?? 0),
    creditBalancePaisa: Number(sqlPayload?.totals?.creditBalancePaisa ?? 0),
  };

  const rawPolicy = sqlPayload?.accountingPolicy ?? {};
  const accountingPolicy: CommissionAccountingPolicy = {
    accrualTrigger:
      rawPolicy.accrualTrigger === "booking_completed"
        ? "booking_completed"
        : DEFAULT_ACCOUNTING_POLICY.accrualTrigger,
    reverseOnCancellation:
      rawPolicy.reverseOnCancellation ??
      DEFAULT_ACCOUNTING_POLICY.reverseOnCancellation,
    reverseOnRefundApproved:
      rawPolicy.reverseOnRefundApproved ??
      DEFAULT_ACCOUNTING_POLICY.reverseOnRefundApproved,
    noShowCommissionRule:
      rawPolicy.noShowCommissionRule === "reverse_accrual"
        ? "reverse_accrual"
        : DEFAULT_ACCOUNTING_POLICY.noShowCommissionRule,
    requireSessionEndForCompletion:
      rawPolicy.requireSessionEndForCompletion ??
      DEFAULT_ACCOUNTING_POLICY.requireSessionEndForCompletion,
  };

  const ledger: CommissionLedgerItem[] = (ledgerRes.data ?? []).map((row) => {
    const summary = summaryMap.get(row.owner_id);
    const bk = row.booking as unknown as { booking_reference: string } | null;

    return {
      id: row.id,
      bookingId: row.booking_id,
      bookingReference: bk?.booking_reference ?? null,
      commissionPaymentId: row.commission_payment_id,
      sourceEvent: row.source_event,
      idempotencyKey: row.idempotency_key,
      ownerId: row.owner_id,
      ownerName: summary?.businessName ?? "Owner",
      entryType: row.entry_type as CommissionEntryType,
      eligibleBookingAmountBdt: Number(row.eligible_booking_amount_bdt),
      commissionRate: Number(row.commission_rate),
      commissionAmountBdt: Number(row.commission_amount_bdt),
      reason: row.reason,
      settlementReference: row.settlement_reference,
      createdAt: row.created_at,
    };
  });

  const statements: CommissionStatementItem[] = (stmtRes.data ?? []).map((s) => ({
    id: s.id,
    ownerId: s.owner_id,
    ownerName: summaryMap.get(s.owner_id)?.businessName ?? "Owner",
    statementMonth: s.statement_month,
    totalEligibleBookingsBdt: Number(s.total_eligible_bookings_bdt),
    totalCommissionBdt: Number(s.total_commission_bdt),
    totalAdjustmentsBdt: Number(s.total_adjustments_bdt),
    totalSettledBdt: Number(s.total_settled_bdt),
    outstandingBdt: Number(s.outstanding_bdt),
    status: s.status,
    issuedAt: s.issued_at,
    dueAt: s.due_at,
  }));

  const settlements: CommissionSettlementPaymentItem[] = (payRes.data ?? []).map(
    (p) => ({
      id: p.id,
      ownerId: p.owner_id,
      ownerName: summaryMap.get(p.owner_id)?.businessName ?? "Owner",
      statementId: p.statement_id,
      amountBdt: Number(p.amount_bdt),
      paymentMethod: p.payment_method as PaymentMethod,
      transactionReference: p.transaction_reference,
      status: p.status,
      notes: p.notes,
      createdAt: p.created_at,
      confirmedAt: p.confirmed_at,
      reversedAt: p.reversed_at,
      reversalReason: p.reversal_reason,
    }),
  );

  return {
    totalGeneratedPaisa,
    totalAdjustmentsPaisa,
    totalSettledPaisa,
    totalOutstandingPaisa,
    reconciliation,
    accountingPolicy,
    ownerSummaries,
    statements,
    settlements,
    ledger: ledger.slice(0, 300),
  };
}

export async function updateOwnerCommissionRateByAdmin(
  input: UpdateOwnerCommissionRateInput,
) {
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const { data: existing, error: fetchError } = await adminClient
    .from("owner_profiles")
    .select("user_id, business_name, custom_commission_rate, custom_commission_effective_from")
    .eq("user_id", input.ownerId)
    .maybeSingle();

  if (fetchError) throw mapPostgresError(fetchError);
  if (!existing) throw new NotFoundError("Owner profile not found.");

  const effectiveFrom =
    input.customCommissionRate === null
      ? null
      : input.customCommissionEffectiveFrom &&
          input.customCommissionEffectiveFrom.length > 0
        ? input.customCommissionEffectiveFrom
        : getDhakaDateKey();

  const { error: updateError } = await adminClient
    .from("owner_profiles")
    .update({
      custom_commission_rate: input.customCommissionRate,
      custom_commission_effective_from: effectiveFrom,
    })
    .eq("user_id", input.ownerId);

  if (updateError) throw mapPostgresError(updateError);

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "commission.owner_rate_updated",
    entityType: "owner_profiles",
    entityId: input.ownerId,
    beforeState: {
      customCommissionRate: existing.custom_commission_rate,
      customCommissionEffectiveFrom: existing.custom_commission_effective_from,
    },
    afterState: {
      customCommissionRate: input.customCommissionRate,
      customCommissionEffectiveFrom: effectiveFrom,
    },
    reason: input.reason,
  });

  return {
    ownerId: input.ownerId,
    customCommissionRate: input.customCommissionRate,
    customCommissionEffectiveFrom: effectiveFrom,
  };
}

export async function generateMonthlyStatementsByAdmin(
  input: GenerateStatementsInput,
) {
  const admin = await requireRole(["admin"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_generate_monthly_commission_statements",
    {
      p_admin_id: admin.id,
      p_statement_month: `${input.statementMonth}-01`,
    },
  );

  if (error) throw mapPostgresError(error);
  const rows = Array.isArray(data) ? data : [];

  for (const row of rows) {
    if (row.owner_id) {
      void notifyUserExternally({
        userId: row.owner_id,
        subject: `Monthly Commission Statement (${input.statementMonth})`,
        body: `Your TurfBD Marketplace monthly commission statement for ${input.statementMonth} is now available in your Owner Commission dashboard.`,
      });
    }
  }

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "commission.statements_generated",
    entityType: "commission_statements",
    afterState: {
      statementMonth: input.statementMonth,
      generatedCount: rows.length,
    },
    reason: `Generated monthly commission statements for ${input.statementMonth}`,
  });

  return { statementMonth: input.statementMonth, generatedCount: rows.length };
}

export async function recordCommissionAdjustmentByAdmin(
  input: CommissionAdjustmentInput,
) {
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_record_commission_adjustment",
    {
      p_admin_id: admin.id,
      p_owner_id: input.ownerId,
      p_entry_type: input.entryType,
      p_amount_bdt: input.amountBdt,
      p_reason: input.reason,
      p_booking_id: input.bookingId ?? undefined,
      p_statement_id: input.statementId ?? undefined,
      p_idempotency_key: input.idempotencyKey ?? undefined,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Adjustment entry failed.");

  if (!row.was_idempotent_replay) {
    await recordAuditLog({
      actorId: admin.id,
      actorRole: admin.role,
      action: `commission.${input.entryType}`,
      entityType: "commission_ledger",
      entityId: row.ledger_id,
      afterState: {
        ownerId: input.ownerId,
        amountBdt: input.amountBdt,
        entryType: input.entryType,
        idempotencyKey: input.idempotencyKey ?? null,
      },
      reason: input.reason,
    });
  }

  return {
    ledgerId: row.ledger_id,
    entryType: row.entry_type,
    commissionAmountBdt: Number(row.commission_amount_bdt),
    wasIdempotentReplay: Boolean(row.was_idempotent_replay),
  };
}

export async function submitOwnerCommissionSettlement(
  input: OwnerSubmitSettlementInput,
) {
  const owner = await requireRole(["owner"]);
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_owner_submit_commission_payment",
    {
      p_owner_id: owner.id,
      p_amount_bdt: Number(input.amountBdt),
      p_payment_method: input.paymentMethod,
      p_transaction_reference: input.transactionReference,
      p_statement_id: input.statementId ?? undefined,
      p_notes: input.notes ?? undefined,
      p_idempotency_key: input.idempotencyKey ?? undefined,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Settlement submission failed.");

  return {
    commissionPaymentId: row.commission_payment_id,
    status: row.status,
    wasIdempotentReplay: Boolean(row.was_idempotent_replay),
  };
}

export async function reverseCommissionSettlementByAdmin(
  input: AdminReverseSettlementInput,
) {
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_admin_reverse_commission_payment",
    {
      p_admin_id: admin.id,
      p_commission_payment_id: input.commissionPaymentId,
      p_reason: input.reason,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Settlement reversal failed.");

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: "commission.settlement_reversed",
    entityType: "commission_payments",
    entityId: input.commissionPaymentId,
    afterState: { status: row.status, ledgerId: row.ledger_id },
    reason: input.reason,
  });

  return {
    commissionPaymentId: row.commission_payment_id,
    status: row.status,
    ledgerId: row.ledger_id,
  };
}

export async function confirmCommissionSettlementByAdmin(
  input: AdminConfirmSettlementInput,
) {
  const admin = await requireRecentAdminAuth();
  const adminClient = createSupabaseAdminClient();

  const { data, error } = await adminClient.rpc(
    "engine_admin_confirm_commission_payment",
    {
      p_admin_id: admin.id,
      p_commission_payment_id: input.commissionPaymentId,
      p_decision: input.decision,
      p_notes: input.notes ?? undefined,
    },
  );

  if (error) throw mapPostgresError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new NotFoundError("Settlement confirmation failed.");

  await recordAuditLog({
    actorId: admin.id,
    actorRole: admin.role,
    action: `commission.settlement_${input.decision}`,
    entityType: "commission_payments",
    entityId: input.commissionPaymentId,
    afterState: { status: row.status, ledgerId: row.ledger_id },
    reason: input.notes ?? `Admin ${input.decision}ed owner settlement`,
  });

  return {
    commissionPaymentId: row.commission_payment_id,
    status: row.status,
    ledgerId: row.ledger_id,
  };
}

export async function exportAdminCommissionsCsv(
  kind: "summary" | "ledger",
): Promise<{ filename: string; csv: string }> {
  const dashboard = await getAdminCommissionDashboard();
  const today = getDhakaDateKey();

  if (kind === "ledger") {
    const csv = buildCsvDocument(
      [
        "Ledger ID",
        "Created At (UTC)",
        "Owner",
        "Booking Reference",
        "Entry Type",
        "Eligible Booking (BDT)",
        "Commission Rate (%)",
        "Commission Amount (BDT)",
        "Settlement Reference",
        "Reason",
      ],
      dashboard.ledger.map((l) => [
        l.id,
        l.createdAt,
        l.ownerName,
        l.bookingReference ?? "",
        l.entryType,
        l.eligibleBookingAmountBdt.toFixed(2),
        l.commissionRate.toFixed(2),
        l.commissionAmountBdt.toFixed(2),
        l.settlementReference ?? "",
        l.reason ?? "",
      ]),
    );
    return { filename: `turfbd-commission-ledger-${today}.csv`, csv };
  }

  const csv = buildCsvDocument(
    [
      "Owner ID",
      "Business Name",
      "Owner Name",
      "Custom Rate (%)",
      "Eligible Bookings (BDT)",
      "Commission Generated (BDT)",
      "Adjustments (BDT)",
      "Settled (BDT)",
      "Outstanding (BDT)",
    ],
    dashboard.ownerSummaries.map((s) => [
      s.ownerId,
      s.businessName,
      s.ownerName,
      s.customCommissionRate !== null ? s.customCommissionRate.toFixed(2) : "Global",
      (s.eligibleBookingsPaisa / 100).toFixed(2),
      (s.generatedPaisa / 100).toFixed(2),
      (s.adjustmentsPaisa / 100).toFixed(2),
      (s.settledPaisa / 100).toFixed(2),
      (s.outstandingPaisa / 100).toFixed(2),
    ]),
  );
  return { filename: `turfbd-commission-summary-${today}.csv`, csv };
}
