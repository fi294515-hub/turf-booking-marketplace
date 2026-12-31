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
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="mb-6 space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Sign in to your account
        </h1>
        <p className="text-sm text-slate-600">
          Manage your turf bookings, payment records, and favorite arenas.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-56 animate-pulse rounded-lg bg-slate-100" />
        }
      >
        <LoginContent searchParams={searchParams} />
      </Suspense>

      <div className="mt-6 space-y-3 border-t border-slate-200 pt-5 text-center text-sm text-slate-600">
        <p>
          New to TurfBD Marketplace?{" "}
          <Link
            href="/register"
            className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
          >
            Create a customer account
          </Link>
        </p>
        <p className="text-xs text-slate-500">
          Manage a turf facility?{" "}
          <Link
            href="/owner-login"
            className="font-medium text-slate-700 hover:underline"
          >
            Turf Owner Portal
          </Link>
        </p>
      </div>
    </div>
  );
}
