import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { TurfCard } from "@/components/features/turfs/turf-card";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicNavbar } from "@/components/layout/public-navbar";
import {
  POPULAR_BD_LOCATIONS,
  TURF_FACILITY_OPTIONS,
} from "@/lib/config/facilities";
import { formatDhakaDateTime } from "@/lib/utils/datetime";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getCurrentCustomerFavoriteIds } from "@/services/favorites.service";
import { getHomepageMarketplaceData } from "@/services/turf-discovery.service";

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Find & Compare Approved Turfs",
    description:
      "Search verified football arenas by area, price in BDT (৳), floodlights, and live slot availability.",
    icon: Search,
  },
  {
    step: "02",
    title: "Submit a Protected Slot Request",
    description:
      "Select your date and time slot. Our server places a temporary reservation hold so no one else can double-book your slot.",
    icon: CalendarCheck2,
  },
  {
    step: "03",
    title: "Pay the Turf Owner Directly",
    description:
      "Once the owner accepts within the response window, pay via bKash, Nagad, Bank Transfer, or approved cash rules and upload your reference.",
    icon: CreditCard,
  },
  {
    step: "04",
    title: "Owner Verifies & Play",
    description:
      "The turf owner confirms receipt of your payment, locking in your confirmed booking reference for match day.",
    icon: CheckCircle2,
  },
] as const;

const FAQ_ITEMS = [
  {
    question: "How do customer payments work on TurfBD Marketplace?",
    answer:
      "Customers pay the turf owner directly using supported payment methods such as bKash, Nagad, or bank transfer (or cash at venue when enabled). After submitting your payment reference, the turf owner verifies receipt before the booking becomes confirmed.",
  },
  {
    question: "How does the platform prevent double bookings?",
    answer:
      "Every booking request is validated on the server inside a PostgreSQL transaction with database-level overlap protection. While an owner reviews your request or awaits payment, a temporary hold blocks conflicting requests on that slot.",
  },
  {
    question: "What happens if an owner does not respond or payment is not completed in time?",
    answer:
      "Requests have configurable deadlines (initially 15 minutes for owner response and 15 minutes for customer payment after acceptance). If a deadline passes, the temporary hold automatically expires and the slot reopens.",
  },
  {
    question: "Are all listed football turfs verified?",
    answer:
      "Yes. Turf owners cannot independently publish listings. Every turf undergoes administrator verification and approval before becoming publicly discoverable.",
  },
  {
    question: "Can I cancel a booking or request a refund?",
    answer:
      "Yes. Customers can submit cancellation requests from their account dashboard in accordance with the platform cancellation and refund policy. Disputes are reviewed by platform administrators with full booking and payment history.",
  },
] as const;

async function NavbarWithSession() {
  const user = await getCurrentUserContext();
  return <PublicNavbar user={user} />;
}

async function LiveMarketplaceSections() {
  const [data, user, favoriteIds] = await Promise.all([
    getHomepageMarketplaceData(),
    getCurrentUserContext(),
    getCurrentCustomerFavoriteIds(),
  ]);

  const favoriteSet = new Set(favoriteIds);
  const isCustomer = user?.role === "customer";

  return (
    <>
      {/* Featured Turfs */}
      <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Verified Arenas
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Featured Football Turfs
            </h2>
          </div>
          <Link
            href="/turfs"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Browse all turfs
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {data.featuredTurfs.length > 0 ? (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.featuredTurfs.map((turf) => (
              <TurfCard
                key={turf.id}
                turf={turf}
                isSaved={favoriteSet.has(turf.id)}
                isAuthenticatedCustomer={isCustomer}
              />
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <ShieldCheck
              className="mx-auto h-9 w-9 text-emerald-700/70"
              aria-hidden="true"
            />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              Approved featured turfs will appear here
            </h3>
            <p className="mx-auto mt-1 max-w-lg text-sm text-slate-600">
              Only administrator-verified turfs are published on the marketplace.
              As owners are onboarded and listings are approved, featured arenas
              will populate automatically from live database records.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link
                href="/turfs"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Explore Directory
              </Link>
              <Link
                href="/owner-login"
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                Owner Portal
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* Recently Added Turfs */}
      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Fresh on the Marketplace
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                Recently Added Turfs
              </h2>
            </div>
            <Link
              href="/turfs?sort=newest"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
            >
              View newest listings
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {data.recentTurfs.length > 0 ? (
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.recentTurfs.map((turf) => (
                <TurfCard
                  key={turf.id}
                  turf={turf}
                  isSaved={favoriteSet.has(turf.id)}
                  isAuthenticatedCustomer={isCustomer}
                />
              ))}
            </div>
          ) : (
            <p className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
              No approved turf listings have been published yet. New arenas
              appear here immediately after administrator approval.
            </p>
          )}
        </div>
      </section>

      {/* Customer Reviews */}
      <section className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Verified Player Feedback
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Customer Reviews
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Only players with completed bookings can publish ratings and reviews.
            </p>
          </div>

          {data.recentReviews.length > 0 ? (
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {data.recentReviews.map((review) => (
                <article
                  key={review.id}
                  className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="flex items-center gap-0.5"
                      aria-label={`Rated ${review.rating} out of 5`}
                    >
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={
                            i < review.rating
                              ? "h-4 w-4 fill-amber-400 text-amber-500"
                              : "h-4 w-4 text-slate-200"
                          }
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <span className="text-xs text-slate-500">
                      {formatDhakaDateTime(review.createdAt, {
                        hour: undefined,
                        minute: undefined,
                      })}
                    </span>
                  </div>

                  <p className="mt-3 flex-1 text-sm leading-6 text-slate-700">
                    {review.comment ?? "Verified completed session rating."}
                  </p>

                  <div className="mt-4 border-t border-slate-100 pt-3 text-xs">
                    <Link
                      href={`/turfs/${review.turfSlug}`}
                      className="font-semibold text-emerald-700 hover:underline"
                    >
                      {review.turfName}
                    </Link>
                    <span className="ml-1.5 text-slate-500">
                      · {review.turfArea}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
              Verified player reviews will appear here automatically once
              completed bookings receive ratings.
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function MarketplaceSectionsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div
            key={idx}
            className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white"
          />
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>

      <main className="flex-1">
        {/* Hero Section with Turf & Location Search */}
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-3xl space-y-5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Verified Football Turfs Across Bangladesh
              </span>
              <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl">
                Discover, compare, and book football turfs with confidence.
              </h1>
              <p className="text-base leading-7 text-slate-600 sm:text-lg">
                Browse administrator-approved turfs in Dhaka, Chattogram, Sylhet,
                and beyond. Check live server-verified slots, pay owners directly
                via bKash or Nagad, and track every booking clearly.
              </p>
            </div>

            {/* Quick Search Form */}
            <form
              action="/turfs"
              method="get"
              className="mt-8 grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 shadow-xs sm:p-4 md:grid-cols-12"
            >
              <div className="relative md:col-span-5">
                <Search
                  className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  name="q"
                  aria-label="Search turf by name"
                  placeholder="Search turf name (e.g. Dhanmondi Arena)..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />
              </div>

              <div className="relative md:col-span-4">
                <MapPin
                  className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  name="area"
                  aria-label="Search by area or neighborhood"
                  placeholder="Area (Dhanmondi, Uttara, Banani...)"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />
              </div>

              <button
                type="submit"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 md:col-span-3 cursor-pointer"
              >
                Find a Turf
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>

            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Double-booking protection
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Asia/Dhaka (UTC+6) live slots
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Direct bKash, Nagad &amp; Bank payment verification
              </span>
            </div>
          </div>
        </section>

        {/* Live Database Sections: Featured, Recently Added & Reviews */}
        <Suspense fallback={<MarketplaceSectionsSkeleton />}>
          <LiveMarketplaceSections />
        </Suspense>

        {/* Popular Locations */}
        <section
          id="popular-locations"
          className="border-t border-slate-200 bg-white"
        >
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Explore by Area
                </p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                  Popular Locations in Bangladesh
                </h2>
              </div>
              <Link
                href="/turfs?view=map"
                className="text-sm font-semibold text-emerald-700 hover:underline"
              >
                Open Map View
              </Link>
            </div>

            <div className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {POPULAR_BD_LOCATIONS.map((loc) => (
                <Link
                  key={`${loc.city}-${loc.area}`}
                  href={`/turfs?city=${encodeURIComponent(loc.city)}&area=${encodeURIComponent(loc.area)}`}
                  className="group rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 group-hover:text-emerald-800">
                      {loc.area}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {loc.city}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{loc.tagline}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* How Booking Works */}
        <section
          id="how-it-works"
          className="border-t border-slate-200 bg-slate-50"
        >
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Simple &amp; Transparent
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                How Turf Booking Works
              </h2>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {HOW_IT_WORKS_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-400">
                        {item.step}
                      </span>
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-slate-900">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-6 text-slate-600">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Facilities & Amenities */}
        <section className="border-t border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Filter What Matters
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                Facilities &amp; Amenities
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Quickly filter arenas by the amenities your squad needs for day or
                night matches.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5">
              {TURF_FACILITY_OPTIONS.map((facility) => (
                <Link
                  key={facility.key}
                  href={`/turfs?facilities=${encodeURIComponent(facility.key)}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-900"
                >
                  <Sparkles
                    className="h-3.5 w-3.5 text-emerald-700"
                    aria-hidden="true"
                  />
                  {facility.label}
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions */}
        <section id="faq" className="border-t border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Need Answers?
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                Frequently Asked Questions
              </h2>
            </div>

            <div className="mt-8 space-y-3">
              {FAQ_ITEMS.map((item) => (
                <details
                  key={item.question}
                  className="group rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                >
                  <summary className="cursor-pointer list-none text-sm font-semibold text-slate-900 flex items-center justify-between gap-4">
                    <span>{item.question}</span>
                    <span className="text-slate-400 group-open:rotate-45 transition-transform">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 text-sm leading-6 text-slate-600">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
