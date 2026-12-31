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
    <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center text-sm font-medium text-slate-800">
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
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 space-y-5">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
        <MailCheck className="h-6 w-6" aria-hidden="true" />
      </div>

      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Verify your email address
        </h1>
        <p className="text-sm leading-6 text-slate-600">
          We sent a verification link to your inbox. Open the link to confirm
          your account and sign in to your customer dashboard.
        </p>
      </div>

      <Suspense fallback={null}>
        <EmailBadge searchParams={searchParams} />
      </Suspense>

      <div className="border-t border-slate-200 pt-4 text-sm text-slate-600">
        <p>
          Already verified?{" "}
          <Link
            href="/login"
            className="font-semibold text-emerald-700 hover:underline"
          >
            Continue to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
