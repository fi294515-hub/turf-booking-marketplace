import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCustomerNavItems } from "@/components/features/customer/customer-nav";
import { EvidenceLinkButton } from "@/components/features/payments/evidence-link-button";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import {
  PAYMENT_STATUS_LABELS,
  ROLE_DASHBOARD_ROUTES,
} from "@/lib/config/constants";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import { PAYMENT_METHOD_LABELS } from "@/lib/validators/payment";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getUnreadNotificationCount } from "@/services/notification.service";
import { listScopedPayments } from "@/services/payment.service";

export const metadata: Metadata = {
  title: "My Payment Records",
};

async function CustomerPaymentsContent() {
  const user = await getCurrentUserContext();

  if (!user) redirect("/login?next=/account/payments");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "customer" && user.role !== "admin") {
    redirect(ROLE_DASHBOARD_ROUTES[user.role]);
  }

  const [payments, unreadCount] = await Promise.all([
    listScopedPayments(),
    getUnreadNotificationCount(),
  ]);

  return (
    <PortalShell
      portalTitle="Customer Account"
      user={user}
      logoutRedirect="/login"
      navItems={getCustomerNavItems("/account/payments", unreadCount)}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Payment Records</h1>
          <p className="text-sm text-slate-600">
            Complete history of your direct customer-to-owner payments and owner
            verification statuses.
          </p>
        </div>

        {payments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
            No payment records submitted yet. Submit payment details from{" "}
            <strong>My Bookings</strong> once a turf owner accepts your booking
            request.
          </div>
        ) : (
          <div className="space-y-3">
            {payments.map((p) => (
              <article
                key={p.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {p.bookingReference}
                      </span>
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
                      <Badge variant="neutral">
                        {PAYMENT_METHOD_LABELS[p.paymentMethod]}
                      </Badge>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">
                      {formatBdtFromPaisa(
                        parseNumericStringToPaisa(p.amountBdt.toFixed(2)),
                      )}{" "}
                      · {p.turfName}
                    </p>
                    <p className="text-xs text-slate-600">
                      Trx Ref:{" "}
                      <strong className="font-mono">
                        {p.transactionReference ?? "N/A"}
                      </strong>{" "}
                      · Submitted {formatDhakaDateTime(p.createdAt)}
                    </p>
                    {p.rejectionReason ? (
                      <p className="text-xs font-medium text-red-700">
                        Rejection reason: {p.rejectionReason}
                      </p>
                    ) : null}
                  </div>
                  {p.hasEvidence ? <EvidenceLinkButton paymentId={p.id} /> : null}
                </div>

                {p.verificationHistory.length > 0 ? (
                  <div className="border-t border-slate-100 pt-2.5">
                    <ul className="space-y-1 text-xs text-slate-600">
                      {p.verificationHistory.map((h) => (
                        <li
                          key={h.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>
                            <strong className="capitalize">
                              {h.action.replaceAll("_", " ")}
                            </strong>
                            {h.notes ? ` — ${h.notes}` : ""}
                          </span>
                          <span className="text-slate-400">
                            {formatDhakaDateTime(h.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </div>
    </PortalShell>
  );
}

export default function CustomerPaymentsPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <CustomerPaymentsContent />
    </Suspense>
  );
}
