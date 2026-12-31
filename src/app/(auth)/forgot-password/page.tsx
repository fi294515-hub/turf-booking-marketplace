import type { Metadata } from "next";
import Link from "next/link";

import { ForgotPasswordForm } from "@/components/features/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Reset Password",
};

export default function ForgotPasswordPage() {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="mb-6 space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Forgot your password?
        </h1>
        <p className="text-sm text-slate-600">
          Enter your registered email address and we will send a secure link to
          reset your password.
        </p>
      </div>

      <ForgotPasswordForm />

      <p className="mt-6 border-t border-slate-200 pt-5 text-center text-sm text-slate-600">
        Remembered your password?{" "}
        <Link
          href="/login"
          className="font-semibold text-emerald-700 hover:underline"
        >
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
