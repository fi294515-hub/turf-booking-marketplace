import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PublicFooter } from "@/components/layout/public-footer";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { APP_NAME } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";

export const metadata: Metadata = {
  title: "Cancellation & Refund Policy",
};

async function NavbarWithSession() {
  const user = await getCurrentUserContext();
  return <PublicNavbar user={user} />;
}

export default function CancellationPolicyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 space-y-6">
          <header className="space-y-1 border-b border-slate-200 pb-4">
            <h1 className="text-2xl font-bold text-slate-900">
              Cancellation &amp; Refund Policy
            </h1>
            <p className="text-xs text-slate-500">
              Effective 2026 · {APP_NAME} (Asia/Dhaka UTC+6)
            </p>
          </header>

          <section className="space-y-2 text-sm leading-6 text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              1. Pre-Payment Cancellations
            </h2>
            <p>
              Booking requests that are still pending owner approval or awaiting
              customer payment can be cancelled directly by the customer from{" "}
              <strong>My Bookings</strong>, releasing the temporary slot hold
              immediately.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-6 text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              2. Confirmed Booking Cancellations
            </h2>
            <p>
              Once payment has been submitted or verified, cancellations enter a{" "}
              <strong>Cancellation Requested</strong> state and require owner or
              administrator approval. Venue-specific cutoff rules and notice
              windows apply.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-6 text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              3. Direct Payment Refunds &amp; Disputes
            </h2>
            <p>
              Because customers transfer booking payments directly to turf
              owners, {APP_NAME} does not provide automatic instant refunds.
              Customers may submit a formal refund request or open a dispute
              from{" "}
              <Link
                href="/account/support"
                className="font-semibold text-emerald-700 underline"
              >
                Support &amp; Disputes
              </Link>
              . Platform administrators review payment evidence, booking
              history, and owner responses before approving or rejecting refund
              requests under published policy.
            </p>
          </section>

          <div className="border-t border-slate-200 pt-4 text-xs text-slate-600">
            Need help with an existing booking? Sign in and visit{" "}
            <Link
              href="/account/support"
              className="font-semibold text-emerald-700 underline"
            >
              Customer Support &amp; Disputes
            </Link>
            .
          </div>
        </article>
      </main>
      <PublicFooter />
    </div>
  );
}
