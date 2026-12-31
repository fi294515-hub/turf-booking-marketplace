import Link from "next/link";
import type { ReactNode } from "react";

import { LogoutButton } from "@/components/features/auth/logout-button";
import { Badge } from "@/components/ui/badge";
import { APP_NAME, ROLE_LABELS } from "@/lib/config/constants";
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
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-sm font-bold text-white">
                TB
              </span>
              <span className="hidden text-sm font-semibold tracking-tight text-slate-900 sm:inline">
                {APP_NAME}
              </span>
            </Link>
            <span className="text-slate-300" aria-hidden="true">
              /
            </span>
            <span className="text-sm font-semibold text-slate-800">
              {portalTitle}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-slate-900">
                {user.fullName}
              </p>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
            <Badge variant="success">{ROLE_LABELS[user.role]}</Badge>
            <LogoutButton redirectTo={logoutRedirect} />
          </div>
        </div>

        <nav
          aria-label={`${portalTitle} navigation`}
          className="border-t border-slate-100 bg-slate-50/70"
        >
          <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8">
            {navItems.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className={
                  item.active
                    ? "whitespace-nowrap rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                    : "whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                }
              >
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}

export function PortalSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="h-14 animate-pulse rounded-xl bg-slate-200/80" />
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="h-28 animate-pulse rounded-xl bg-slate-200/70" />
          <div className="h-28 animate-pulse rounded-xl bg-slate-200/70" />
          <div className="h-28 animate-pulse rounded-xl bg-slate-200/70" />
        </div>
      </div>
    </div>
  );
}
