import {
  Ban,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  ReceiptText,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { OwnerAgreementCard } from "@/components/features/owner/owner-agreement-card";
import { getOwnerNavItems } from "@/components/features/owner/owner-nav";
import { PortalShell, PortalSkeleton } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import { ConfigurationError } from "@/lib/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatBdtFromPaisa } from "@/lib/utils/currency";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getOwnerOverviewMetrics } from "@/services/owner-dashboard.service";

export const metadata: Metadata = {
  title: "Turf Owner Overview",
};

async function OwnerDashboardContent({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const [{ notice }, user] = await Promise.all([
    searchParams,
    getCurrentUserContext(),
  ]);

  if (!user) redirect("/owner-login?next=/owner");
  if (user.status === "suspended") redirect("/suspended");
  if (user.role !== "owner") redirect(ROLE_DASHBOARD_ROUTES[user.role]);

  const supabase = await createSupabaseServerClient();
  let configError: string | null = null;
  let ownerProfile: {
    business_name: string | null;
    business_phone: string | null;
    city: string | null;
    verification_status: string | null;
    agreement_signed_at: string | null;
    agreement_version: string | null;
  } | null = null;
  let metrics: Awaited<ReturnType<typeof getOwnerOverviewMetrics>> | null = null;

  try {
    const [ownerProfileRes, m] = await Promise.all([
      supabase
        .from("owner_profiles")
        .select(
          "business_name, business_phone, city, verification_status, agreement_signed_at, agreement_version",
        )
        .eq("user_id", user.id)
        .maybeSingle(),
      getOwnerOverviewMetrics(),
    ]);
    ownerProfile = ownerProfileRes.data;
    metrics = m;
  } catch (error) {
    if (error instanceof ConfigurationError) {
      configError = error.message;
    } else {
      throw error;
    }
  }

  if (configError || !metrics) {
    return (
      <PortalShell
        portalTitle="Owner Portal"
        user={user}
        logoutRedirect="/owner-login"
        navItems={getOwnerNavItems("/owner", 0)}
      >
        <Alert variant="error" title="Owner Dashboard Temporarily Unavailable">
          {configError ??
            "Required server database configuration is incomplete. Critical owner operations are disabled until resolved."}
        </Alert>
      </PortalShell>
    );
  }

  const requestMetrics = [
    {
      label: "Today's Requests",
      value: metrics.todayRequestsCount,
      icon: CalendarDays,
    },
    {
      label: "Pending Owner Approval",
      value: metrics.pendingRequestsCount,
      icon: Clock,
    },
    {
      label: "Accepted — Awaiting Payment",
      value: metrics.acceptedAwaitingPaymentCount,
      icon: CreditCard,
    },
    {
      label: "Payment Verification Pending",
      value: metrics.paymentVerificationPendingCount,
      icon: ReceiptText,
    },
    {
      label: "Cancellation Requests",
      value: metrics.cancellationRequestsCount,
      icon: Ban,
    },
  ];

  const confirmedMetrics = [
    {
      label: "Confirmed Bookings",
      value: metrics.confirmedBookingsCount,
      sub: `${metrics.upcomingConfirmedCount} upcoming`,
    },
    {
      label: "Completed Bookings",
      value: metrics.completedBookingsCount,
      sub: `${metrics.rejectedBookingsCount} rejected`,
    },
    {
      label: "Confirmed Booking Value",
      value: formatBdtFromPaisa(metrics.confirmedBookingValuePaisa),
      sub: "Direct customer payments",
    },
    {
      label: "Outstanding Commission",
      value: formatBdtFromPaisa(metrics.outstandingCommissionPaisa),
      sub: "Payable to platform",
    },
  ];

  return (
    <PortalShell
      portalTitle="Owner Portal"
      user={user}
      logoutRedirect="/owner-login"
      navItems={getOwnerNavItems("/owner", metrics.unreadNotificationsCount)}
    >
      <div className="space-y-6">
        {notice === "unauthorized_area" ? (
          <Alert variant="warning">
            You do not have permission to access that portal area. You have been
            returned to your turf owner dashboard.
          </Alert>
        ) : null}

        <section className="rounded-2xl border border-line bg-surface p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-3xl font-black italic uppercase tracking-tight text-ink sm:text-4xl">
                  {ownerProfile?.business_name ?? user.fullName}
                </h1>
                <Badge
                  variant={
                    ownerProfile?.verification_status === "verified"
                      ? "success"
                      : "warning"
                  }
                >
                  Verification: {ownerProfile?.verification_status ?? "pending"}
                </Badge>
              </div>
              <p className="text-sm text-muted">
                {metrics.assignedTurfsCount} assigned{" "}
                {metrics.assignedTurfsCount === 1 ? "turf" : "turfs"} ·{" "}
                {ownerProfile?.city ?? "Dhaka"}
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/owner/turfs"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-violet px-4 text-xs font-bold text-white transition-colors hover:bg-violet-hover"
              >
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                Manage Turfs &amp; Slots
              </Link>
              <Link
                href="/owner/calendar"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-control bg-raised px-4 text-xs font-bold text-ink transition-colors hover:border-accent hover:text-accent"
              >
                <CalendarDays className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                Booking Calendar
              </Link>
            </div>
          </div>
        </section>

        <OwnerAgreementCard
          agreementSignedAt={ownerProfile?.agreement_signed_at ?? null}
          agreementVersion={ownerProfile?.agreement_version ?? null}
        />

        {/* Booking Requests & Action Queue */}
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
              Booking requests &amp; pending actions
            </h2>
            <p className="text-xs text-muted">
              Unconfirmed requests and payment verifications requiring owner
              attention.
            </p>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            {requestMetrics.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="rounded-xl border border-line bg-surface p-4"
                >
                  <div className="flex items-center justify-between text-muted">
                    <span className="text-xs font-bold">{item.label}</span>
                    <Icon
                      className="h-4 w-4 text-amber-300"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-2 font-display text-4xl font-black text-ink">
                    {item.value}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Confirmed Bookings & Financial Summary */}
        <section className="space-y-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-2xl font-black italic uppercase tracking-tight text-lime">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              Confirmed bookings &amp; financials
            </h2>
            <p className="text-xs text-muted">
              Verified bookings only — unverified payment submissions are never
              counted as confirmed revenue.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {confirmedMetrics.map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-line bg-surface p-5"
              >
                <p className="text-xs font-bold uppercase tracking-wider text-muted">
                  {item.label}
                </p>
                <p className="mt-2 font-display text-3xl font-black text-ink">
                  {item.value}
                </p>
                <p className="mt-1 text-xs text-muted">{item.sub}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </PortalShell>
  );
}

export default function OwnerDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <OwnerDashboardContent searchParams={searchParams} />
    </Suspense>
  );
}
