import { Building2, Compass, Heart, Menu, Ticket, User } from "lucide-react";
import Link from "next/link";

import { BrandMark } from "@/components/layout/brand-mark";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import type { AuthenticatedUserContext } from "@/services/auth-context.service";

interface PublicNavbarProps {
  user?: AuthenticatedUserContext | null;
}

export function PublicNavbar({ user }: PublicNavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-line/85 bg-paper/85 backdrop-blur-xl">
      <div className="mx-auto flex min-h-[68px] w-full max-w-[1320px] items-center justify-between gap-2 px-3.5 sm:min-h-[74px] sm:gap-3 sm:px-8 lg:px-12">
        <BrandMark />

        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-1 rounded-full border border-line/85 bg-surface/85 p-1 text-sm font-semibold whitespace-nowrap xl:flex"
        >
          <Link
            href="/turfs"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-accent transition-colors hover:bg-raised hover:text-lime"
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            Explore arenas
          </Link>
          <Link
            href="/#popular-locations"
            className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-muted transition-colors hover:bg-raised hover:text-ink"
          >
            Locations
          </Link>
          <Link
            href="/#how-it-works"
            className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-muted transition-colors hover:bg-raised hover:text-ink"
          >
            How it works
          </Link>
          <Link
            href="/#faq"
            className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-muted transition-colors hover:bg-raised hover:text-ink"
          >
            FAQ
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {user ? (
            <>
              {user.role === "customer" ? (
                <Link
                  href="/account/favorites"
                  className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-control/80 bg-surface px-3 text-sm font-bold text-ink transition-all hover:border-accent hover:text-accent sm:min-h-11 sm:px-3.5"
                >
                  <Heart className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span className="hidden sm:inline">Saved</span>
                </Link>
              ) : null}
              <Link
                href={
                  user.role === "customer"
                    ? "/account/bookings"
                    : ROLE_DASHBOARD_ROUTES[user.role]
                }
                className="inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-accent/30 bg-violet px-3.5 text-sm font-bold text-white shadow-[0_8px_24px_rgba(37,99,235,0.36)] transition-all hover:bg-violet-hover sm:min-h-11 sm:px-5"
              >
                {user.role === "customer" ? (
                  <>
                    <Ticket className="h-4 w-4" aria-hidden="true" />
                    <span>My bookings</span>
                  </>
                ) : user.role === "owner" ? (
                  <>
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    <span>Owner Portal</span>
                  </>
                ) : (
                  <>
                    <User className="h-4 w-4" aria-hidden="true" />
                    <span>Dashboard</span>
                  </>
                )}
              </Link>
            </>
          ) : (
            <>
              {/* Always-visible 1-click Turf Owner Portal pill across all screen sizes */}
              <Link
                href="/owner-login"
                className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-xl border border-accent/45 bg-violet-tint px-2.5 text-[11px] font-extrabold text-accent shadow-[0_4px_16px_rgba(37,99,235,0.2)] transition-all hover:border-accent hover:bg-violet hover:text-white sm:min-h-11 sm:gap-1.5 sm:px-4 sm:text-sm"
              >
                <Building2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                <span className="sm:hidden">Owner</span>
                <span className="hidden sm:inline">Owner Portal</span>
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-9 items-center justify-center whitespace-nowrap rounded-xl border border-control/80 bg-surface px-2.5 text-[11px] font-bold text-ink transition-all hover:border-accent hover:text-accent sm:min-h-11 sm:px-4 sm:text-sm"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="hidden min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-lime px-4 text-xs font-extrabold text-paper shadow-[0_8px_24px_rgba(216,255,75,0.22)] transition-all hover:bg-[#e5ff78] sm:inline-flex sm:min-h-11 sm:px-5 sm:text-sm"
              >
                <Ticket className="h-4 w-4" aria-hidden="true" />
                <span>Join free</span>
              </Link>
            </>
          )}

          {/* Accessible Mobile & Tablet Navigation Menu */}
          <details className="relative xl:hidden">
            <summary
              aria-label="Open navigation menu"
              className="grid size-9 cursor-pointer list-none place-items-center rounded-xl border border-control/80 bg-surface text-ink transition-colors hover:border-accent hover:text-accent sm:size-10"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </summary>
            <nav
              aria-label="Mobile navigation"
              className="absolute right-0 z-50 mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-2xl border border-control/90 bg-[#070d1a] p-2 shadow-[0_24px_56px_rgba(0,0,0,0.92)] ring-1 ring-white/10"
            >
              {!user ? (
                <Link
                  href="/register"
                  className="mb-1.5 flex items-center justify-center gap-2 rounded-xl bg-lime px-3.5 py-2.5 text-xs font-extrabold text-paper shadow-sm hover:bg-[#e5ff78] sm:hidden"
                >
                  <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                  Join TurfBD Free
                </Link>
              ) : null}
              <Link
                href="/turfs"
                className="block rounded-xl px-3.5 py-2.5 text-sm font-bold text-accent hover:bg-raised"
              >
                Explore arenas
              </Link>
              <Link
                href="/#popular-locations"
                className="block rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ink hover:bg-raised"
              >
                Popular locations
              </Link>
              <Link
                href="/#how-it-works"
                className="block rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ink hover:bg-raised"
              >
                How it works
              </Link>
              <Link
                href="/#faq"
                className="block rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ink hover:bg-raised"
              >
                FAQ
              </Link>
              {!user ? (
                <Link
                  href="/owner-login"
                  className="mt-1 flex items-center gap-2 border-t border-line px-3.5 pt-3 pb-2 text-xs font-extrabold uppercase tracking-wider text-accent hover:bg-raised"
                >
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Turf Owner Portal →
                </Link>
              ) : null}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
