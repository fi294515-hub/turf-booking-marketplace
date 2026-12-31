import type { Metadata } from "next";
import Link from "next/link";

import { ForgotPasswordForm } from "@/components/features/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Reset Password",
};

export default function ForgotPasswordPage() {
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-[0_18px_48px_rgba(0,0,0,0.45)] sm:p-8">
      <div className="mb-6 space-y-1.5">
        <h1 className="font-display text-4xl leading-none font-black italic tracking-[-0.04em] text-ink uppercase">
          Reset password
        </h1>
        <p className="text-sm text-muted">
          Enter your registered email address and we will send a secure link to
          reset your password.
        </p>
      </div>

      <ForgotPasswordForm />

      <p className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">
        Remembered your password?{" "}
        <Link href="/login" className="font-bold text-lime hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
