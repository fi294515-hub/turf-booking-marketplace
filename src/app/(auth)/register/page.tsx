import type { Metadata } from "next";
import Link from "next/link";

import { RegisterForm } from "@/components/features/auth/register-form";

export const metadata: Metadata = {
  title: "Create Customer Account",
};

export default function RegisterPage() {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="mb-6 space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Create your account
        </h1>
        <p className="text-sm text-slate-600">
          Book verified football turfs across Bangladesh in minutes.
        </p>
      </div>

      <RegisterForm />

      <p className="mt-6 border-t border-slate-200 pt-5 text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
