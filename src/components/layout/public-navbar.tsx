import { Compass, Heart, User } from "lucide-react";
import Link from "next/link";

import { APP_NAME, ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import type { AuthenticatedUserContext } from "@/services/auth-context.service";

interface PublicNavbarProps {
  user?: AuthenticatedUserContext | null;
}

export function PublicNavbar({ user }: PublicNavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-sm font-bold text-white">
              TB
            </span>
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight text-slate-900">
                {APP_NAME}
              </p>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                Bangladesh Turf Booking
              </p>
            </div>
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-6 md:flex">
            <Link
              href="/turfs"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-emerald-700"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              Find a Turf
            </Link>
            <Link
              href="/#popular-locations"
              className="text-sm font-medium text-slate-700 hover:text-emerald-700"
            >
              Locations
            </Link>
            <Link
              href="/#how-it-works"
              className="text-sm font-medium text-slate-700 hover:text-emerald-700"
            >
              How It Works
            </Link>
            <Link
              href="/#faq"
              className="text-sm font-medium text-slate-700 hover:text-emerald-700"
            >
              FAQ
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/turfs"
            className="inline-flex items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 md:hidden"
          >
            Find a Turf
          </Link>

          {user ? (
            <>
              {user.role === "customer" ? (
                <Link
                  href="/account/favorites"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Heart className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span className="hidden sm:inline">Favorites</span>
                </Link>
              ) : null}
              <Link
                href={ROLE_DASHBOARD_ROUTES[user.role]}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                Dashboard
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/owner-login"
                className="hidden text-xs font-medium text-slate-600 hover:text-slate-900 lg:inline"
              >
                Owner Portal
              </Link>
              <Link
                href="/login"
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
              >
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
