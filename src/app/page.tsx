import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  CreditCard,
  Heart,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Zap,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { HeroSearchForm } from "@/components/features/turfs/hero-search-form";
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

const SHELL = "mx-auto w-full max-w-[1320px] px-5 sm:px-8 lg:px-12";

const QUICK_FILTERS = [
  { label: "All arenas", href: "/turfs", active: true },
  { label: "Floodlights", href: "/turfs?facilities=floodlights", active: false },
  { label: "FIFA Turf", href: "/turfs?facilities=fifa_turf", active: false },
  { label: "Parking", href: "/turfs?facilities=parking", active: false },
  { label: "Dhaka", href: "/turfs?city=Dhaka", active: false },
  { label: "Chattogram", href: "/turfs?city=Chattogram", active: false },
] as const;

const HOW_IT_WORKS_STEPS = [
  {
    step: "1",
    title: "Find your venue",
    description:
      "Filter verified football turfs by area, BDT price, floodlights, and live slot availability.",
    icon: Search,
  },
  {
    step: "2",
    title: "Lock your slot",
    description:
      "Pick a date and time. Our system places a temporary reservation hold so no one else can double-book your slot.",
    icon: CalendarCheck2,
  },
  {
    step: "3",
    title: "Pay owner directly",
    description:
      "Once accepted, pay via bKash, Nagad, or bank transfer and submit your transaction reference.",
    icon: CreditCard,
  },
  {
    step: "4",
    title: "Get game-ready",
    description:
      "The owner verifies receipt and confirms your match booking reference for kickoff.",
    icon: Zap,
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
    question:
      "What happens if an owner does not respond or payment is not completed in time?",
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
  await connection();
  const [data, user, favoriteIds] = await Promise.all([
    getHomepageMarketplaceData(),
    getCurrentUserContext(),
    getCurrentCustomerFavoriteIds(),
  ]);

  const favoriteSet = new Set(favoriteIds);
  const isCustomer = user?.role === "customer";

  return (
    <>
      {/* Popular / Featured Venues */}
      <section
        id="venues"
        aria-labelledby="venues-title"
        className={`${SHELL} mt-12 scroll-mt-20 pb-16 lg:mt-14`}
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase sm:text-sm">
              <span className="h-[3px] w-5 -skew-x-20 bg-accent" />
              Find your field
            </p>
            <h2
              id="venues-title"
              className="mt-1.5 font-display text-[clamp(2.4rem,4.4vw,4rem)] leading-none font-black italic tracking-[-0.02em] text-ink uppercase"
            >
              Popular venues
            </h2>
            <p className="mt-2.5 text-sm text-muted">
              Administrator-verified football arenas across Bangladesh, ready
              for your next match.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={isCustomer ? "/account/favorites" : "/login?next=/account/favorites"}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-control bg-surface px-3.5 text-sm font-bold text-ink transition-colors hover:border-accent hover:text-accent"
            >
              <Heart className="h-4 w-4 text-accent" aria-hidden="true" />
              Saved{favoriteIds.length > 0 ? ` (${favoriteIds.length})` : ""}
            </Link>
            <Link
              href="/turfs"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-violet-tint px-4 text-sm font-extrabold text-accent transition-colors hover:bg-violet-tint-hover"
            >
              Explore all
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Quick Filter Pills */}
        <div
          aria-label="Quick venue filters"
          className="my-6 flex flex-wrap gap-2.5"
        >
          {QUICK_FILTERS.map((filter) => (
            <Link
              key={filter.label}
              href={filter.href}
              className={
                filter.active
                  ? "inline-flex min-h-11 items-center gap-2 rounded-full border border-lime bg-lime px-4 text-sm font-extrabold text-paper transition-colors hover:bg-[#ecff87]"
                  : "inline-flex min-h-11 items-center gap-2 rounded-full border border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:border-accent hover:text-accent"
              }
            >
              {filter.label}
            </Link>
          ))}
        </div>

        {data.featuredTurfs.length > 0 ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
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
          <div className="rounded-2xl border border-line bg-surface p-8 text-center sm:p-12">
            <div className="mx-auto grid size-14 place-items-center rounded-xl bg-violet-tint text-accent">
              <ShieldCheck className="h-7 w-7" aria-hidden="true" />
            </div>
            <h3 className="mt-4 font-display text-3xl font-black italic uppercase tracking-tight text-ink">
              Verified Arenas Going Live Soon
            </h3>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted">
              Only administrator-approved football turfs appear publicly on
              TurfBD. As owners complete onboarding and verification, featured
              arenas populate automatically from live database records.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/turfs"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-violet px-5 text-sm font-bold text-white transition-colors hover:bg-violet-hover"
              >
                Explore Directory
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/owner-login"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-control bg-raised px-5 text-sm font-bold text-ink transition-colors hover:border-accent hover:text-accent"
              >
                Turf Owner Portal
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* Recently Added Turfs (only show full grid or clean compact banner) */}
      {data.recentTurfs.length > 0 ? (
        <section className="border-t border-line bg-paper py-14">
          <div className={SHELL}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase sm:text-sm">
                  <span className="h-[3px] w-5 -skew-x-20 bg-accent" />
                  Fresh on the pitch
                </p>
                <h2 className="mt-1.5 font-display text-[clamp(2rem,3.8vw,3.3rem)] leading-none font-black italic tracking-[-0.04em] text-ink uppercase">
                  Recently added turfs
                </h2>
              </div>
              <Link
                href="/turfs?sort=newest"
                className="inline-flex min-h-10 items-center gap-1.5 text-sm font-bold text-accent transition-colors hover:text-lime"
              >
                View newest listings
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {data.recentTurfs.map((turf) => (
                <TurfCard
                  key={turf.id}
                  turf={turf}
                  isSaved={favoriteSet.has(turf.id)}
                  isAuthenticatedCustomer={isCustomer}
                />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Verified Player Reviews */}
      <section className="border-t border-line bg-paper py-14">
        <div className={SHELL}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase sm:text-sm">
                <span className="h-[3px] w-5 -skew-x-20 bg-accent" />
                Verified player feedback
              </p>
              <h2 className="mt-1.5 font-display text-[clamp(2rem,3.8vw,3.3rem)] leading-none font-black italic tracking-[-0.04em] text-ink uppercase">
                Squad reviews
              </h2>
              <p className="mt-2 text-sm text-muted">
                Only players with completed, verified sessions can publish
                ratings and reviews.
              </p>
            </div>
          </div>

          {data.recentReviews.length > 0 ? (
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {data.recentReviews.map((review) => (
                <article
                  key={review.id}
                  className="flex flex-col rounded-xl border border-line bg-surface p-5 transition-colors hover:border-control"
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
                              ? "h-4 w-4 fill-star text-star"
                              : "h-4 w-4 text-line"
                          }
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <span className="text-xs font-medium text-muted">
                      {formatDhakaDateTime(review.createdAt, {
                        hour: undefined,
                        minute: undefined,
                      })}
                    </span>
                  </div>

                  <p className="mt-3.5 flex-1 text-sm leading-6 text-ink/90">
                    {review.comment ?? "Verified completed session rating."}
                  </p>

                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs">
                    <Link
                      href={`/turfs/${review.turfSlug}`}
                      className="font-bold text-accent hover:text-lime hover:underline"
                    >
                      {review.turfName}
                    </Link>
                    <span className="text-muted">{review.turfArea}</span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface px-6 py-5 text-sm text-muted">
              <p>
                Verified player reviews appear here automatically after squads
                complete their booked sessions.
              </p>
              <Link
                href="/turfs"
                className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-lime hover:underline"
              >
                Book your first match
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function MarketplaceSectionsSkeleton() {
  return (
    <div className={`${SHELL} mt-12 pb-16`}>
      <div className="grid gap-5 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div
            key={idx}
            className="h-[340px] animate-pulse rounded-xl border border-line bg-surface"
          />
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>

      <main className="flex-1">
        {/* Hero Section — Exact Figma Make Nocturnal Stadium Aesthetic */}
        <section
          aria-labelledby="hero-title"
          className="relative isolate overflow-hidden bg-[#0a1810] text-white"
        >
          <Image
            src="/images/hero-turf.jpg"
            alt="Floodlit night football turf arena in Bangladesh"
            fill
            priority
            sizes="100vw"
            className="-z-20 object-cover object-[64%_60%]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(3,12,7,0.95)_0%,rgba(3,12,7,0.74)_38%,rgba(3,12,7,0.22)_74%,rgba(3,12,7,0.1)_100%)] max-sm:bg-[linear-gradient(90deg,rgba(3,12,7,0.94),rgba(3,12,7,0.72))]"
          />

          <div
            className={`${SHELL} relative flex min-h-[505px] flex-col justify-center pt-12 pb-[105px] lg:min-h-[530px]`}
          >
            <div className="mb-5 flex w-fit items-center gap-2 rounded-full border border-lime/50 bg-[#101a10]/90 px-3.5 py-1.5 text-xs font-extrabold tracking-[0.14em] text-lime uppercase sm:text-sm">
              <span className="size-2 rounded-full bg-lime shadow-[0_0_8px_#ddfc51]" />
              Bangladesh, game on
            </div>

            <h1
              id="hero-title"
              className="font-display text-[clamp(3.8rem,8.4vw,7.4rem)] leading-[0.88] font-black italic tracking-[-0.025em] uppercase"
            >
              Book it.
              <br />
              <span className="text-lime">Play it.</span>
            </h1>

            <p className="mt-6 max-w-[420px] text-base leading-relaxed text-[#eef2e9] sm:text-lg">
              Find verified football turfs across Dhaka, Chattogram &amp;
              Sylhet. Lock your slot, rally your squad, and get in the game.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-[#d6e0d2]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-lime" aria-hidden="true" />
                Zero double-booking holds
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-lime" aria-hidden="true" />
                Live Asia/Dhaka slots
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-lime" aria-hidden="true" />
                Direct bKash &amp; Nagad verification
              </span>
            </div>

            <span
              aria-hidden="true"
              className="absolute right-12 bottom-[78px] hidden items-center gap-2.5 text-xs font-extrabold tracking-[0.16em] text-lime uppercase lg:flex"
            >
              <span className="h-px w-9 bg-lime" />
              The city is your playground
            </span>
          </div>
        </section>

        {/* Overlapping Floating Search Bar */}
        <div className={`${SHELL} relative z-10 -mt-[46px]`}>
          <HeroSearchForm />
        </div>

        {/* Live Database Sections: Featured, Recently Added & Verified Reviews */}
        <Suspense fallback={<MarketplaceSectionsSkeleton />}>
          <LiveMarketplaceSections />
        </Suspense>

        {/* How It Works — Exact Figma Make Lime Condensed Strip */}
        <section
          id="how-it-works"
          className="border-y border-line bg-surface py-14 sm:py-16"
        >
          <div className={SHELL}>
            <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase sm:text-sm">
              <span className="h-[3px] w-5 -skew-x-20 bg-accent" />
              Simple &amp; transparent
            </p>
            <h2 className="mt-1.5 font-display text-[clamp(2.3rem,4.5vw,3.6rem)] leading-none font-black italic tracking-[-0.02em] text-lime uppercase">
              From search to kickoff.
            </h2>

            <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {HOW_IT_WORKS_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.step}
                    className="flex gap-3.5 border-t border-line pt-5"
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-raised text-lime ring-1 ring-inset ring-line">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-base font-extrabold text-ink">
                        {item.step}. {item.title}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted">
                        {item.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Popular Locations in Bangladesh */}
        <section id="popular-locations" className="bg-paper py-14 sm:py-16">
          <div className={SHELL}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase sm:text-sm">
                  <span className="h-[3px] w-5 -skew-x-20 bg-accent" />
                  Explore by area
                </p>
                <h2 className="mt-1.5 font-display text-[clamp(2.1rem,4vw,3.4rem)] leading-none font-black italic tracking-[-0.02em] text-ink uppercase">
                  Popular neighborhoods
                </h2>
              </div>
              <Link
                href="/turfs?view=map"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-control bg-surface px-4 text-xs font-extrabold uppercase tracking-wider text-accent transition-colors hover:border-accent hover:text-lime"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Open Map View
              </Link>
            </div>

            <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {POPULAR_BD_LOCATIONS.map((loc) => (
                <Link
                  key={`${loc.city}-${loc.area}`}
                  href={`/turfs?city=${encodeURIComponent(loc.city)}&area=${encodeURIComponent(loc.area)}`}
                  className="group rounded-xl border border-line bg-surface p-4 transition-all hover:border-accent hover:bg-raised"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-extrabold tracking-tight text-ink transition-colors group-hover:text-lime">
                      {loc.area}
                    </span>
                    <span className="rounded-md bg-violet-tint px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-accent">
                      {loc.city}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-muted">
                    {loc.tagline}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Facilities & Amenities */}
        <section className="border-t border-line bg-surface/60 py-14">
          <div className={SHELL}>
            <div className="max-w-2xl">
              <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase sm:text-sm">
                <span className="h-[3px] w-5 -skew-x-20 bg-accent" />
                Filter what matters
              </p>
              <h2 className="mt-1.5 font-display text-[clamp(2.1rem,3.6vw,3.1rem)] leading-none font-black italic tracking-[-0.02em] text-ink uppercase">
                Arena facilities &amp; gear
              </h2>
              <p className="mt-2 text-sm text-muted">
                Jump directly to venues equipped for high-intensity day or night
                matches.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5">
              {TURF_FACILITY_OPTIONS.map((facility) => (
                <Link
                  key={facility.key}
                  href={`/turfs?facilities=${encodeURIComponent(facility.key)}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-control bg-surface px-4 text-sm font-bold text-ink transition-colors hover:border-lime hover:bg-lime hover:text-paper"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {facility.label}
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions */}
        <section id="faq" className="border-t border-line bg-paper py-14 sm:py-16">
          <div className="mx-auto w-full max-w-4xl px-5 sm:px-8">
            <div className="text-center">
              <p className="inline-flex items-center gap-2 text-xs font-extrabold tracking-[0.14em] text-accent uppercase sm:text-sm">
                <span className="h-[3px] w-5 -skew-x-20 bg-accent" />
                Need answers?
              </p>
              <h2 className="mt-1.5 font-display text-[clamp(2.1rem,4vw,3.3rem)] leading-none font-black italic tracking-[-0.02em] text-ink uppercase">
                Frequently asked questions
              </h2>
            </div>

            <div className="mt-8 space-y-3">
              {FAQ_ITEMS.map((item) => (
                <details
                  key={item.question}
                  className="group rounded-xl border border-line bg-surface p-5 transition-colors open:border-accent/60"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-ink sm:text-base">
                    <span>{item.question}</span>
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-raised text-lg font-bold text-lime transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-3.5 border-t border-line/70 pt-3.5 text-sm leading-6 text-muted">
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
