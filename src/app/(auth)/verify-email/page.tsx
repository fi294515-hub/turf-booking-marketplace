import { MailCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "Verify Your Email",
};

async function EmailBadge({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;
  if (!email) return null;

  return (
    <p className="rounded-lg border border-line bg-paper px-3 py-2.5 text-center text-sm font-bold text-lime">
      {email}
    </p>
  );
}

export default function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  return (
    <div className="space-y-5 rounded-2xl border border-line bg-surface p-6 shadow-[0_18px_48px_rgba(0,0,0,0.45)] sm:p-8">
      <div className="grid size-12 place-items-center rounded-xl bg-lime/12 text-lime ring-1 ring-inset ring-lime/35">
        <MailCheck className="h-6 w-6" aria-hidden="true" />
      </div>

      <div className="space-y-1.5">
        <h1 className="font-display text-4xl leading-none font-black italic tracking-[-0.04em] text-ink uppercase">
          Verify your email
        </h1>
        <p className="text-sm leading-6 text-muted">
          We sent a verification link to your inbox. Open the link to confirm
          your account and sign in to your customer dashboard.
        </p>
      </div>

      <Suspense fallback={null}>
        <EmailBadge searchParams={searchParams} />
      </Suspense>

      <div className="border-t border-line pt-4 text-sm text-muted">
        <p>
          Already verified?{" "}
          <Link href="/login" className="font-bold text-lime hover:underline">
            Continue to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
