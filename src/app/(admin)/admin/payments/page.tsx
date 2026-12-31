import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getAdminNavItems } from "@/components/features/admin/admin-nav";
import { EvidenceLinkButton } from "@/components/features/payments/evidence-link-button";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  PAYMENT_STATUS_LABELS,
  ROLE_DASHBOARD_ROUTES,
} from "@/lib/config/constants";
import { ConfigurationError } from "@/lib/errors";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import { PAYMENT_METHOD_LABELS } from "@/lib/validators/payment";
import { getCurrentUserContext } from "@/services/auth-context.service";
import {
  listScopedPayments,
  type PaymentRecordItem,
} from "@/services/payment.service";

export const metadata: Metadata = {
  title: "Admin — Payment Monitoring",
};

async function AdminPaymentsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/admin-login?next=/admin/payments");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "admin") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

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
          <h1 className="text-xl font-bold text-slate-900">
            Payment Verification Monitoring
          </h1>
          <p className="text-sm text-slate-600">
            Audit direct customer-to-owner payment records and verification
            history. Unverified submissions are strictly separated from verified
            totals.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Verified Direct Payments
            </p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-800">
              {formatBdtFromPaisa(verifiedPaisa)}
            </p>
            <p className="text-xs text-slate-500">{verifiedCount} verified</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Pending / Unverified
            </p>
            <p className="mt-1.5 text-2xl font-bold text-amber-800">
              {formatBdtFromPaisa(pendingPaisa)}
            </p>
            <p className="text-xs text-slate-500">
              {pendingCount} awaiting owner verification
            </p>
          </div>
        </div>

        {configMissing ? (
          <Alert variant="warning" title="Service-Role Key Required">
            Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> to monitor
            platform-wide payment verification records.
          </Alert>
        ) : payments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
            No customer payment records submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Booking / Turf</th>
                  <th className="px-4 py-3">Parties</th>
                  <th className="px-4 py-3">Method &amp; Ref</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-slate-900">
                        {p.bookingReference}
                      </p>
                      <p className="text-slate-600">{p.turfName}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <p>Customer: {p.customerName}</p>
                      <p className="text-slate-500">Owner: {p.ownerName}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {PAYMENT_METHOD_LABELS[p.paymentMethod]}
                      </p>
                      <p className="font-mono text-slate-500">
                        {p.transactionReference ?? "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {formatBdtFromPaisa(
                        parseNumericStringToPaisa(p.amountBdt.toFixed(2)),
                      )}
                      <span className="block text-[10px] font-normal text-slate-500">
                        {formatDhakaDateTime(p.createdAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          p.status === "verified" || p.status === "cash_received"
                            ? "success"
                            : p.status === "rejected"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {PAYMENT_STATUS_LABELS[p.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.hasEvidence ? (
                        <EvidenceLinkButton paymentId={p.id} />
                      ) : (
                        <span className="text-slate-400">None</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
