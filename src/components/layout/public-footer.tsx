import { ShieldCheck } from "lucide-react";
import Link from "next/link";

import { BrandMark } from "@/components/layout/brand-mark";
import { APP_NAME, BUSINESS_TIMEZONE } from "@/lib/config/constants";

export function PublicFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-line bg-[#040807]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/45 to-transparent"
      />
      <div className="mx-auto w-full max-w-[1320px] px-5 py-14 sm:px-8 lg:px-12">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <BrandMark size="sm" />
            <p className="text-sm leading-6 text-muted">
              Bangladesh&apos;s verified football turf booking marketplace.
              Compare approved arenas, lock server-verified slots, and pay
              owners directly via bKash, Nagad, Bank, or Cash.
            </p>
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-semibold text-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>
                {BUSINESS_TIMEZONE} (UTC+6) · BDT (৳)
              </span>
            </div>
          </div>

          <div className="space-y-3.5">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.16em] text-lime">
              Marketplace
            </h3>
            <ul className="space-y-2.5 text-sm text-muted">
              <li>
                <Link href="/turfs" className="transition-colors hover:text-accent">
                  Explore all venues
                </Link>
              </li>
              <li>
                <Link
                  href="/turfs?view=map"
                  className="transition-colors hover:text-accent"
                >
                  Interactive Arena Map
                </Link>
              </li>
              <li>
                <Link
                  href="/turfs?city=Dhaka"
                  className="transition-colors hover:text-accent"
                >
                  Dhaka Turfs
                </Link>
              </li>
              <li>
                <Link
                  href="/turfs?city=Chattogram"
                  className="transition-colors hover:text-accent"
                >
                  Chattogram Turfs
                </Link>
              </li>
              <li>
                <Link
                  href="/turfs?city=Sylhet"
                  className="transition-colors hover:text-accent"
                >
                  Sylhet Turfs
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3.5">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.16em] text-lime">
              Accounts &amp; Partners
            </h3>
            <ul className="space-y-2.5 text-sm text-muted">
              <li>
                <Link
                  href="/register"
                  className="transition-colors hover:text-accent"
                >
                  Customer Registration
                </Link>
              </li>
              <li>
                <Link
                  href="/login"
                  className="transition-colors hover:text-accent"
                >
                  Customer Sign In
                </Link>
              </li>
              <li>
                <Link
                  href="/owner-login"
                  className="transition-colors hover:text-accent"
                >
                  Turf Owner Portal
                </Link>
              </li>
              <li>
                <Link
                  href="/account/favorites"
                  className="transition-colors hover:text-accent"
                >
                  Saved Favorites
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3.5">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.16em] text-lime">
              Policies &amp; Support
            </h3>
            <ul className="space-y-2.5 text-sm text-muted">
              <li>
                <Link
                  href="/cancellation-policy"
                  className="transition-colors hover:text-accent"
                >
                  Cancellation &amp; Refund Policy
                </Link>
              </li>
              <li>
                <Link
                  href="/privacy"
                  className="transition-colors hover:text-accent"
                >
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link
                  href="/terms"
                  className="transition-colors hover:text-accent"
                >
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link
                  href="/account/support"
                  className="transition-colors hover:text-accent"
                >
                  Support &amp; Disputes
                </Link>
              </li>
              <li>
                <a
                  href="mailto:support@turfbd.marketplace"
                  className="transition-colors hover:text-accent"
                >
                  support@turfbd.marketplace
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-line/80 pt-6 text-xs text-muted sm:flex-row">
          <p>&copy; 2027 {APP_NAME}. All rights reserved.</p>
          <p className="text-muted/80">
            Only administrator-approved football arenas are published publicly.
          </p>
        </div>
      </div>
    </footer>
  );
}
