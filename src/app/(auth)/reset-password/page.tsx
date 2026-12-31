import type { Metadata } from "next";

import { ResetPasswordForm } from "@/components/features/auth/reset-password-form";

export const metadata: Metadata = {
  title: "Set New Password",
};

export default function ResetPasswordPage() {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="mb-6 space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Set your new password
        </h1>
        <p className="text-sm text-slate-600">
          Choose a strong password to secure your TurfBD Marketplace account.
        </p>
      </div>

      <ResetPasswordForm />
    </div>
  );
}
