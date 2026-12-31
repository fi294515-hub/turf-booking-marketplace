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
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-[0_18px_48px_rgba(0,0,0,0.45)] sm:p-8">
      <div className="mb-6 space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-violet-tint px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-accent">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Restricted Administrator Access
        </span>
        <h1 className="font-display text-4xl leading-none font-black italic tracking-[-0.04em] text-ink uppercase">
          Admin sign in
        </h1>
        <p className="text-sm text-muted">
          Authorized marketplace administrators only. All administrative actions
          are recorded in the immutable audit log.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-56 animate-pulse rounded-xl bg-raised" />
        }
      >
        <AdminLoginContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
