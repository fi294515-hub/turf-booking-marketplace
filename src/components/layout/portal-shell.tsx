import Link from "next/link";
import type { ReactNode } from "react";

import { LogoutButton } from "@/components/features/auth/logout-button";
import { BrandMark } from "@/components/layout/brand-mark";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS } from "@/lib/config/constants";
import type { AuthenticatedUserContext } from "@/services/auth-context.service";

interface PortalShellProps {
  portalTitle: string;
  user: AuthenticatedUserContext;
  logoutRedirect: string;
  navItems: readonly { label: string; href: string; active?: boolean }[];
  children: ReactNode;
}

export function PortalShell({
  portalTitle,
  user,
  logoutRedirect,
  navItems,
  children,
}: PortalShellProps) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper text-ink">
      <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/85 backdrop-blur-xl">
        <div className="mx-auto flex min-h-[68px] w-full max-w-[1320px] items-center justify-between gap-2 px-4 sm:min-h-[72px] sm:gap-4 sm:px-8 lg:px-12">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <BrandMark size="sm" />
            <span className="text-line" aria-hidden="true">
              /
            </span>
            <span className="truncate font-display text-base font-black italic uppercase tracking-tight text-accent sm:text-xl">
              {portalTitle}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-bold text-ink">{user.fullName}</p>
              <p className="text-xs text-muted">{user.email}</p>
            </div>
            <Badge variant="success" className="hidden sm:inline-flex">
              {ROLE_LABELS[user.role]}
            </Badge>
            <LogoutButton redirectTo={logoutRedirect} />
          </div>
        </div>

        <nav
          aria-label={`${portalTitle} navigation`}
          className="border-t border-line/70 bg-surface/85"
        >
          <div className="mx-auto flex w-full max-w-[1320px] gap-1.5 overflow-x-auto px-4 py-2.5 sm:px-8 lg:px-12">
            {navItems.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className={
                  item.active
                    ? "whitespace-nowrap rounded-full border border-lime bg-lime px-4 py-1.5 text-xs font-extrabold text-paper shadow-[0_4px_14px_rgba(216,255,75,0.2)] transition-all"
                    : "whitespace-nowrap rounded-full border border-transparent px-3.5 py-1.5 text-xs font-bold text-muted transition-all hover:border-control/70 hover:bg-raised hover:text-ink"
                }
              >
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-[1320px] min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8 lg:px-12">
        {children}
      </main>
    </div>
  );
}

export function PortalSkeleton() {
  return (
    <div className="min-h-screen bg-paper p-6">
      <div className="mx-auto max-w-[1320px] space-y-6">
        <div className="h-16 animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="h-28 animate-pulse rounded-2xl border border-line bg-surface" />
          <div className="h-28 animate-pulse rounded-2xl border border-line bg-surface" />
          <div className="h-28 animate-pulse rounded-2xl border border-line bg-surface" />
        </div>
      </div>
    </div>
  );
}
