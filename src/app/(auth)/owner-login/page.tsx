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
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="mb-6 space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
          <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
          Turf Owner Portal
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Owner sign in
        </h1>
        <p className="text-sm text-slate-600">
          Owner accounts are onboarded and verified by platform administrators.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-56 animate-pulse rounded-lg bg-slate-100" />
        }
      >
        <OwnerLoginContent searchParams={searchParams} />
      </Suspense>

      <p className="mt-6 border-t border-slate-200 pt-5 text-center text-xs text-slate-500">
        Looking to book a turf as a player?{" "}
        <Link
          href="/login"
          className="font-semibold text-emerald-700 hover:underline"
        >
          Customer Sign In
        </Link>
      </p>
    </div>
  );
}
