import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { LoginForm } from "@/components/features/auth/login-form";

export const metadata: Metadata = {
  title: "Administrator Sign In",
};

async function AdminLoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  return (
    <LoginForm
      portal="admin"
      nextPath={params.next}
      initialNotice={params.error}
    />
  );
}

export default function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="mb-6 space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-800">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Restricted Administrator Access
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Administrator sign in
        </h1>
        <p className="text-sm text-slate-600">
          Authorized marketplace administrators only. All administrative actions
          are recorded in the immutable audit log.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-56 animate-pulse rounded-lg bg-slate-100" />
        }
      >
        <AdminLoginContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
