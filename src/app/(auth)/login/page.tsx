import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { LoginForm } from "@/components/features/auth/login-form";

export const metadata: Metadata = {
  title: "Customer Sign In",
};

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  return (
    <LoginForm
      portal="customer"
      nextPath={params.next}
      initialNotice={params.error}
    />
  );
}

export default function CustomerLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-[0_18px_48px_rgba(0,0,0,0.45)] sm:p-8">
      <div className="mb-6 space-y-1.5">
        <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.16em] text-accent uppercase">
          <span className="h-[3px] w-4 rounded-full bg-lime" />
          Player access
        </p>
        <h1 className="font-display text-4xl leading-none font-black italic tracking-[-0.02em] text-ink uppercase">
          Sign in
        </h1>
        <p className="text-sm text-muted">
          Manage your turf bookings, payment records, and saved arenas.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-56 animate-pulse rounded-xl bg-raised" />
        }
      >
        <LoginContent searchParams={searchParams} />
      </Suspense>

      <div className="mt-6 space-y-3 border-t border-line pt-5 text-center text-sm text-muted">
        <p>
          New to TurfBD?{" "}
          <Link
            href="/register"
            className="whitespace-nowrap font-bold text-lime hover:underline"
          >
            Create an account
          </Link>
        </p>
        <p className="text-xs text-muted">
          Manage a turf facility?{" "}
          <Link
            href="/owner-login"
            className="font-bold text-accent hover:underline"
          >
            Turf Owner Portal
          </Link>
        </p>
      </div>
    </div>
  );
}
