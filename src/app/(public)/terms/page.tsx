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
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-12 sm:px-8">
        <article className="space-y-6 rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <header className="space-y-1.5 border-b border-line pb-4">
            <h1 className="font-display text-4xl font-black italic uppercase tracking-tight text-ink">
              Terms of Service
            </h1>
            <p className="text-xs font-semibold text-muted">
              Effective 2026 · {APP_NAME} (Bangladesh · Asia/Dhaka UTC+6)
            </p>
          </header>

          <section className="space-y-2 text-sm leading-6 text-muted">
            <h2 className="text-base font-extrabold text-ink">
              1. Marketplace Role
            </h2>
            <p>
              {APP_NAME} operates an online discovery and booking marketplace
              connecting customers with administrator-approved football turf
              owners in Bangladesh. Turf facilities are independently owned and
              operated by verified owners.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-6 text-muted">
            <h2 className="text-base font-extrabold text-ink">
              2. Booking Holds &amp; Price Snapshot
            </h2>
            <p>
              When you submit a booking request, a temporary reservation hold is
              created at the locked slot price snapshot. Holds expire
              automatically if the owner does not respond or if payment is not
              submitted within the configured platform deadline.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-6 text-muted">
            <h2 className="text-base font-extrabold text-ink">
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

          <section className="space-y-2 text-sm leading-6 text-muted">
            <h2 className="text-base font-extrabold text-ink">
              4. Reviews &amp; Account Conduct
            </h2>
            <p>
              Only customers who have completed a verified booking may submit a
              review. Fraudulent payment submissions, abusive content, or
              repeated no-shows may result in account suspension by platform
              administrators.
            </p>
          </section>

          <div className="border-t border-line pt-4 text-xs text-muted">
            See also our{" "}
            <Link
              href="/cancellation-policy"
              className="font-bold text-lime underline"
            >
              Cancellation &amp; Refund Policy
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="font-bold text-accent underline">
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
