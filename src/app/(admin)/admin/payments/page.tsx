import type { Metadata } from "next";
import { Suspense } from "react";

import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { AdminPaymentsReconciliationClient } from "@/components/features/payments/admin-payments-reconciliation-client";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { ConfigurationError } from "@/lib/errors";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { requireAdminPageSession } from "@/services/auth-context.service";
import {
  listScopedPayments,
  type PaymentRecordItem,
} from "@/services/payment.service";

export const metadata: Metadata = {
  title: "Admin — Payment Monitoring & Reconciliation",
};

async function AdminPaymentsContent() {
  const { user } = await requireAdminPageSession("/admin/payments");

  let configMissing = false;
  let payments: PaymentRecordItem[] = [];

  try {
    payments = await listScopedPayments();
  } catch (error) {
    if (error instanceof ConfigurationError) {
      configMissing = true;
    } else {
      throw error;
    }
  }

  // Strictly separate verified direct payments from unverified pending submissions (PRD 2.3)
  let verifiedPaisa = 0;
  let pendingPaisa = 0;
  let verifiedCount = 0;
  let pendingCount = 0;
  let flaggedCount = 0;
  let discrepancyCount = 0;

  for (const p of payments) {
    const paisa = parseNumericStringToPaisa(p.amountBdt.toFixed(2));
    if (p.status === "verified" || p.status === "cash_received") {
      verifiedPaisa += paisa;
      verifiedCount += 1;
    } else if (
      p.status === "verification_pending" ||
      p.status === "evidence_submitted" ||
      p.status === "cash_pending"
    ) {
      pendingPaisa += paisa;
      pendingCount += 1;
    }
    if (p.fraudRiskLevel !== "none") flaggedCount += 1;
    if (p.reconciliationStatus === "discrepancy") discrepancyCount += 1;
  }

  return (
    <PortalShell
      portalTitle="Administrator Control Panel"
      user={user}
      logoutRedirect="/admin-login"
      navItems={getAdminNavItems("/admin/payments")}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-ink">
            Payment Verification, Fraud Alerts &amp; Reconciliation
          </h1>
          <p className="text-sm text-muted">
            Audit direct customer-to-owner payment records, duplicate TrxID /
            reused screenshot flags, and manual financial reconciliation.
            Screenshots are supporting evidence only — never proof of funds.
          </p>
        </div>

        {configMissing ? (
          <Alert variant="error" title="Service Unavailable — Configuration Error">
            Required server database credentials (<code>SUPABASE_SERVICE_ROLE_KEY</code>) are
            missing. Payment monitoring and reconciliation are disabled until
            configured.
          </Alert>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-lime/35 bg-surface p-4 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Verified Direct Payments
                </p>
                <p className="mt-1.5 text-2xl font-bold text-lime">
                  {formatBdtFromPaisa(verifiedPaisa)}
                </p>
                <p className="text-xs text-muted">{verifiedCount} verified</p>
              </div>
              <div className="rounded-xl border border-amber-400/35 bg-surface p-4 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Pending / Unverified
                </p>
                <p className="mt-1.5 text-2xl font-bold text-amber-200">
                  {formatBdtFromPaisa(pendingPaisa)}
                </p>
                <p className="text-xs text-muted">
                  {pendingCount} awaiting owner verification
                </p>
              </div>
              <div className="rounded-xl border border-rose-500/40 bg-surface p-4 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Fraud Flags Detected
                </p>
                <p className="mt-1.5 text-2xl font-bold text-rose-300">
                  {flaggedCount}
                </p>
                <p className="text-xs text-muted">
                  Duplicate TrxID / reused image / anomalies
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Reconciliation Discrepancies
                </p>
                <p className="mt-1.5 text-2xl font-bold text-ink">
                  {discrepancyCount}
                </p>
                <p className="text-xs text-muted">
                  Flagged during manual admin reconciliation
                </p>
              </div>
            </div>

            <AdminPaymentsReconciliationClient payments={payments} />
          </>
        )}
      </div>
    </PortalShell>
  );
}

export default function AdminPaymentsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <AdminPaymentsContent />
    </Suspense>
  );
}
