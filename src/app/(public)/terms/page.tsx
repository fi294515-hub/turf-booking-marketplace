import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PublicFooter } from "@/components/layout/public-footer";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { APP_NAME } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";

export const metadata: Metadata = {
  title: "Terms of Service",
};

async function NavbarWithSession() {
  const user = await getCurrentUserContext();
  return <PublicNavbar user={user} />;
}

export default function TermsOfServicePage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 space-y-6">
          <header className="space-y-1 border-b border-slate-200 pb-4">
            <h1 className="text-2xl font-bold text-slate-900">
              Terms of Service
            </h1>
            <p className="text-xs text-slate-500">
              Effective 2026 · {APP_NAME} (Bangladesh · Asia/Dhaka UTC+6)
            </p>
          </header>

          <section className="space-y-2 text-sm leading-6 text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              1. Marketplace Role
            </h2>
            <p>
              {APP_NAME} operates an online discovery and booking marketplace
              connecting customers with administrator-approved football turf
              owners in Bangladesh. Turf facilities are independently owned and
              operated by verified owners.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-6 text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              2. Booking Holds &amp; Price Snapshot
            </h2>
            <p>
              When you submit a booking request, a temporary reservation hold is
              created at the locked slot price snapshot. Holds expire
              automatically if the owner does not respond or if payment is not
              submitted within the configured platform deadline.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-6 text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              3. Direct Customer-to-Owner Payments
            </h2>
            <p>
              Customers pay turf owners directly via approved methods (such as
              bKash, Nagad, bank transfer, or cash at venue where enabled).
              Uploading a payment screenshot is supporting evidence only — a
              booking is confirmed only after the turf owner verifies receipt of
              funds.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-6 text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              4. Reviews &amp; Account Conduct
            </h2>
            <p>
              Only customers who have completed a verified booking may submit a
              review. Fraudulent payment submissions, abusive content, or
              repeated no-shows may result in account suspension by platform
              administrators.
            </p>
          </section>

          <div className="border-t border-slate-200 pt-4 text-xs text-slate-600">
            See also our{" "}
            <Link
              href="/cancellation-policy"
              className="font-semibold text-emerald-700 underline"
            >
              Cancellation &amp; Refund Policy
            </Link>{" "}
            and{" "}
            <Link
              href="/privacy"
              className="font-semibold text-emerald-700 underline"
            >
              Privacy Policy
            </Link>
            .
          </div>
        </article>
      </main>
      <PublicFooter />
    </div>
  );
}
