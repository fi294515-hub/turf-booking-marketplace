import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PublicFooter } from "@/components/layout/public-footer";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { APP_NAME } from "@/lib/config/constants";
import { getCurrentUserContext } from "@/services/auth-context.service";

export const metadata: Metadata = {
  title: "Privacy Policy",
};

async function NavbarWithSession() {
  const user = await getCurrentUserContext();
  return <PublicNavbar user={user} />;
}

export default function PrivacyPolicyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 space-y-6">
          <header className="space-y-1 border-b border-slate-200 pb-4">
            <h1 className="text-2xl font-bold text-slate-900">
              Privacy Policy
            </h1>
            <p className="text-xs text-slate-500">
              Effective 2026 · {APP_NAME} (Bangladesh)
            </p>
          </header>

          <section className="space-y-2 text-sm leading-6 text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              1. Information We Collect
            </h2>
            <p>
              We collect only the minimum personal information necessary to
              operate verified football turf bookings: your name, email address,
              Bangladesh mobile number, booking requests, and optional payment
              evidence images uploaded for owner verification.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-6 text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              2. How Information Is Shared
            </h2>
            <p>
              Customer contact details and payment references are shared only
              with the assigned turf owner for booking fulfilment and with
              authorized platform administrators for payment verification,
              dispute resolution, and fraud prevention. Payment screenshots are
              stored in private access-controlled buckets using short-lived
              signed links.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-6 text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              3. Data Retention &amp; Security
            </h2>
            <p>
              Financial commission ledgers, payment verification logs, and
              booking histories are retained as immutable audit records in
              accordance with marketplace accounting requirements. Access is
              enforced via PostgreSQL Row Level Security (RLS) and role-based
              server authorization.
            </p>
          </section>

          <div className="border-t border-slate-200 pt-4 text-xs text-slate-600">
            Questions? Contact{" "}
            <a
              href="mailto:support@turfbd.marketplace"
              className="font-semibold text-emerald-700 underline"
            >
              support@turfbd.marketplace
            </a>{" "}
            or review our{" "}
            <Link href="/terms" className="font-semibold text-emerald-700 underline">
              Terms of Service
            </Link>
            .
          </div>
        </article>
      </main>
      <PublicFooter />
    </div>
  );
}
