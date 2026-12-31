import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { LoginForm } from "@/components/features/auth/login-form";

export const metadata: Metadata = {
  title: "Turf Owner Sign In",
};

async function OwnerLoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  return (
    <LoginForm
      portal="owner"
      nextPath={params.next}
      initialNotice={params.error}
    />
  );
}

export default function OwnerLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-[0_18px_48px_rgba(0,0,0,0.45)] sm:p-8">
      <div className="mb-6 space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-lime/40 bg-lime/12 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-lime">
          <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
          Turf Owner Portal
        </span>
        <h1 className="font-display text-4xl leading-none font-black italic tracking-[-0.04em] text-ink uppercase">
          Owner sign in
        </h1>
        <p className="text-sm text-muted">
          Owner accounts are onboarded and verified by platform administrators.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-56 animate-pulse rounded-xl bg-raised" />
        }
      >
        <OwnerLoginContent searchParams={searchParams} />
      </Suspense>

      <p className="mt-6 border-t border-line pt-5 text-center text-xs text-muted">
        Looking to book a turf as a player?{" "}
        <Link href="/login" className="font-bold text-accent hover:underline">
          Customer Sign In
        </Link>
      </p>
    </div>
  );
}
