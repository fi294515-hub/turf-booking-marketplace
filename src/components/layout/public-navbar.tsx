import { Heart, Menu, Ticket, User } from "lucide-react";
import Link from "next/link";

import { BrandMark } from "@/components/layout/brand-mark";
import { ROLE_DASHBOARD_ROUTES } from "@/lib/config/constants";
import type { AuthenticatedUserContext } from "@/services/auth-context.service";

interface PublicNavbarProps {
  user?: AuthenticatedUserContext | null;
}

export function PublicNavbar({ user }: PublicNavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur-md">
      <div className="mx-auto flex min-h-[70px] w-full max-w-[1320px] items-center justify-between gap-3 px-5 sm:px-8 lg:px-12">
        <BrandMark />

        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-8 text-sm font-bold md:flex"
        >
          <Link
            href="/turfs"
            className="inline-flex min-h-11 items-center text-accent transition-colors hover:text-lime"
          >
            Explore venues
          </Link>
          <Link
            href="/#popular-locations"
            className="inline-flex min-h-11 items-center text-ink transition-colors hover:text-accent"
          >
            Locations
          </Link>
          <Link
            href="/#how-it-works"
            className="inline-flex min-h-11 items-center text-ink transition-colors hover:text-accent"
          >
            How it works
          </Link>
          <Link
            href="/#faq"
            className="inline-flex min-h-11 items-center text-ink transition-colors hover:text-accent"
          >
            FAQ
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              {user.role === "customer" ? (
                <Link
                  href="/account/favorites"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-control/80 bg-surface px-3 text-sm font-bold text-ink transition-colors hover:border-accent hover:text-accent sm:min-h-11 sm:px-3.5"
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
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-violet px-3.5 text-sm font-bold text-white shadow-[0_6px_18px_rgba(96,41,237,0.3)] transition-colors hover:bg-violet-hover sm:min-h-11 sm:px-5"
              >
                {user.role === "customer" ? (
                  <>
                    <Ticket className="h-4 w-4" aria-hidden="true" />
                    <span>My bookings</span>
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
              <Link
                href="/owner-login"
                className="hidden min-h-11 items-center px-2 text-sm font-bold text-muted transition-colors hover:text-ink lg:inline-flex"
              >
                Owner portal
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-control/80 bg-surface px-3 text-xs font-bold text-ink transition-colors hover:border-accent hover:text-accent sm:min-h-11 sm:px-4 sm:text-sm"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-violet px-3 text-xs font-bold text-white shadow-[0_6px_18px_rgba(96,41,237,0.3)] transition-colors hover:bg-violet-hover sm:min-h-11 sm:px-5 sm:text-sm"
              >
                <Ticket className="hidden h-4 w-4 sm:block" aria-hidden="true" />
                <span>Join free</span>
              </Link>
            </>
          )}

          {/* Accessible Mobile Navigation Menu */}
          <details className="relative md:hidden">
            <summary
              aria-label="Open navigation menu"
              className="grid size-10 cursor-pointer list-none place-items-center rounded-lg border border-control/80 bg-surface text-ink transition-colors hover:border-accent hover:text-accent"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </summary>
            <nav
              aria-label="Mobile navigation"
              className="absolute right-0 mt-2 w-56 rounded-xl border border-line bg-surface p-2 shadow-[0_18px_40px_rgba(0,0,0,0.65)]"
            >
              <Link
                href="/turfs"
                className="block rounded-lg px-3 py-2.5 text-sm font-bold text-accent hover:bg-raised"
              >
                Explore venues
              </Link>
              <Link
                href="/#popular-locations"
                className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-ink hover:bg-raised"
              >
                Popular locations
              </Link>
              <Link
                href="/#how-it-works"
                className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-ink hover:bg-raised"
              >
                How it works
              </Link>
              <Link
                href="/#faq"
                className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-ink hover:bg-raised"
              >
                FAQ
              </Link>
              {!user ? (
                <Link
                  href="/owner-login"
                  className="mt-1 block border-t border-line px-3 pt-3 pb-2 text-xs font-bold uppercase tracking-wider text-lime hover:bg-raised"
                >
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
