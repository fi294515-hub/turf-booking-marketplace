import Link from "next/link";

import { APP_NAME, BUSINESS_TIMEZONE } from "@/lib/config/constants";

export function PublicFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-xs font-bold text-white">
                TB
              </span>
              <span className="text-sm font-bold text-slate-900">{APP_NAME}</span>
            </div>
            <p className="text-sm leading-6 text-slate-600">
              Bangladesh&apos;s verified football turf booking marketplace. Compare
              approved arenas, check live slot availability, and book with
              transparent direct owner payment tracking.
            </p>
            <p className="text-xs text-slate-500">
              Operating timezone: {BUSINESS_TIMEZONE} (UTC+6) · Currency: BDT (৳)
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900">
              Marketplace
            </h3>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>
                <Link href="/turfs" className="hover:text-emerald-700">
                  Find a Turf
                </Link>
              </li>
              <li>
                <Link href="/turfs?city=Dhaka" className="hover:text-emerald-700">
                  Dhaka Turfs
                </Link>
              </li>
              <li>
                <Link href="/turfs?city=Chattogram" className="hover:text-emerald-700">
                  Chattogram Turfs
                </Link>
              </li>
              <li>
                <Link href="/turfs?city=Sylhet" className="hover:text-emerald-700">
                  Sylhet Turfs
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900">
              Accounts &amp; Partners
            </h3>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>
                <Link href="/register" className="hover:text-emerald-700">
                  Customer Registration
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-emerald-700">
                  Customer Sign In
                </Link>
              </li>
              <li>
                <Link href="/owner-login" className="hover:text-emerald-700">
                  Turf Owner Portal
                </Link>
              </li>
              <li>
                <Link href="/account/favorites" className="hover:text-emerald-700">
                  Saved Favorites
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900">
              Policies &amp; Support
            </h3>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>
                <Link href="/cancellation-policy" className="hover:text-emerald-700">
                  Cancellation &amp; Refund Policy
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-emerald-700">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-emerald-700">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/account/support" className="hover:text-emerald-700">
                  Customer Support &amp; Disputes
                </Link>
              </li>
              <li>
                <a
                  href="mailto:support@turfbd.marketplace"
                  className="hover:text-emerald-700"
                >
                  support@turfbd.marketplace
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row">
          <p>&copy; 2026 {APP_NAME}. All rights reserved.</p>
          <p>Only administrator-approved football turfs are listed publicly.</p>
        </div>
      </div>
    </footer>
  );
}
