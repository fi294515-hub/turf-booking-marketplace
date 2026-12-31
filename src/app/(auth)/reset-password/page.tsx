import type { Metadata } from "next";

import { ResetPasswordForm } from "@/components/features/auth/reset-password-form";

export const metadata: Metadata = {
  title: "Set New Password",
};

export default function ResetPasswordPage() {
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-[0_18px_48px_rgba(0,0,0,0.45)] sm:p-8">
      <div className="mb-6 space-y-1.5">
        <h1 className="font-display text-4xl leading-none font-black italic tracking-[-0.04em] text-ink uppercase">
          New password
        </h1>
        <p className="text-sm text-muted">
          Choose a strong password to secure your TurfBD Marketplace account.
        </p>
      </div>

      <ResetPasswordForm />
    </div>
  );
}
