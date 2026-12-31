import { ShieldOff } from "lucide-react";
import type { Metadata } from "next";

import { LogoutButton } from "@/components/features/auth/logout-button";

export const metadata: Metadata = {
  title: "Account Suspended",
};

export default function SuspendedAccountPage() {
  return (
    <div className="rounded-2xl border border-red-200 bg-white p-6 shadow-xs sm:p-8 space-y-5">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-700">
        <ShieldOff className="h-6 w-6" aria-hidden="true" />
      </div>

      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Account suspended
        </h1>
        <p className="text-sm leading-6 text-slate-600">
          Access to restricted marketplace features has been suspended by a
          platform administrator. If you believe this was in error, please
          contact platform support for review.
        </p>
      </div>

      <div className="border-t border-slate-200 pt-4">
        <LogoutButton redirectTo="/login" variant="secondary" />
      </div>
    </div>
  );
}
