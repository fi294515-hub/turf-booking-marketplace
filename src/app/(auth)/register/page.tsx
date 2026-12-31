import type { Metadata } from "next";
import Link from "next/link";

import { RegisterForm } from "@/components/features/auth/register-form";

export const metadata: Metadata = {
  title: "Create Customer Account",
};

export default function RegisterPage() {
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-[0_18px_48px_rgba(0,0,0,0.45)] sm:p-8">
      <div className="mb-6 space-y-1.5">
        <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase">
          <span className="h-[3px] w-4 -skew-x-20 bg-accent" />
          Join the game
        </p>
        <h1 className="font-display text-4xl leading-none font-black italic tracking-[-0.04em] text-ink uppercase">
          Create account
        </h1>
        <p className="text-sm text-muted">
          Book verified football turfs across Bangladesh in minutes.
        </p>
      </div>

      <RegisterForm />

      <p className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-bold text-lime hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
