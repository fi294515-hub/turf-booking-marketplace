import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/layout/brand-mark";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-paper text-ink">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-[radial-gradient(ellipse_65%_60%_at_50%_0%,rgba(16,185,129,0.2),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="bg-pitch-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_65%)]"
      />

      <header className="relative z-10 border-b border-line/80 bg-paper/80 backdrop-blur-xl">
        <div className="mx-auto flex min-h-[72px] w-full max-w-[1320px] items-center justify-between px-5 sm:px-8 lg:px-12">
          <BrandMark size="sm" />
          <Link
            href="/"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-surface/90 px-3.5 text-xs font-bold text-muted transition-all hover:border-accent/60 hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to marketplace
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10 sm:px-6">
        {children}
      </main>
    </div>
  );
}
