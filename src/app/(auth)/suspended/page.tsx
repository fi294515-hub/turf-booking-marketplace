import { ShieldOff } from "lucide-react";
import type { Metadata } from "next";

import { LogoutButton } from "@/components/features/auth/logout-button";

export const metadata: Metadata = {
  title: "Account Suspended",
};

export default function SuspendedAccountPage() {
  return (
    <div className="space-y-5 rounded-2xl border border-rose-400/40 bg-surface p-6 shadow-[0_18px_48px_rgba(0,0,0,0.45)] sm:p-8">
      <div className="grid size-12 place-items-center rounded-xl bg-rose-500/15 text-rose-300 ring-1 ring-inset ring-rose-400/35">
        <ShieldOff className="h-6 w-6" aria-hidden="true" />
      </div>

      <div className="space-y-1.5">
        <h1 className="font-display text-4xl leading-none font-black italic tracking-[-0.04em] text-ink uppercase">
          Account suspended
        </h1>
        <p className="text-sm leading-6 text-muted">
          Access to restricted marketplace features has been suspended by a
          platform administrator. If you believe this was in error, please
          contact platform support for review.
        </p>
      </div>

      <div className="border-t border-line pt-4">
        <LogoutButton redirectTo="/login" variant="secondary" />
      </div>
    </div>
  );
}
