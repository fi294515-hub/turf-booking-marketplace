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
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-12 sm:px-8">
        <article className="space-y-6 rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <header className="space-y-1.5 border-b border-line pb-4">
            <h1 className="font-display text-4xl font-black italic uppercase tracking-tight text-ink">
              Privacy Policy
            </h1>
            <p className="text-xs font-semibold text-muted">
              Effective 2026 · {APP_NAME} (Bangladesh)
            </p>
          </header>

          <section className="space-y-2 text-sm leading-6 text-muted">
            <h2 className="text-base font-extrabold text-ink">
              1. Information We Collect
            </h2>
            <p>
              We collect only the minimum personal information necessary to
              operate verified football turf bookings: your name, email address,
              Bangladesh mobile number, booking requests, and optional payment
              evidence images uploaded for owner verification.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-6 text-muted">
            <h2 className="text-base font-extrabold text-ink">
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

          <section className="space-y-2 text-sm leading-6 text-muted">
            <h2 className="text-base font-extrabold text-ink">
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

          <div className="border-t border-line pt-4 text-xs text-muted">
            Questions? Contact{" "}
            <a
              href="mailto:support@turfbd.marketplace"
              className="font-bold text-lime underline"
            >
              support@turfbd.marketplace
            </a>{" "}
            or review our{" "}
            <Link href="/terms" className="font-bold text-accent underline">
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
