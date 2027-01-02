import {
  ArrowRight,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  CreditCard,
  Heart,
  Lock,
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

const SHELL = "mx-auto w-full max-w-[1320px] px-4 sm:px-8 lg:px-12";

const QUICK_FILTERS = [
  { label: "All arenas", href: "/turfs", active: true },
  { label: "Floodlights", href: "/turfs?facilities=floodlights", active: false },
  { label: "FIFA Turf", href: "/turfs?facilities=fifa_turf", active: false },
  { label: "Parking", href: "/turfs?facilities=parking", active: false },
  { label: "Dhaka", href: "/turfs?city=Dhaka", active: false },
  { label: "Chattogram", href: "/turfs?city=Chattogram", active: false },
  { label: "Map View", href: "/turfs?view=map", active: false },
] as const;

const PLATFORM_PILLARS = [
  {
    icon: Lock,
    title: "Zero Double-Booking",
    detail: "Database-locked temporary holds protect every requested slot",
  },
  {
    icon: CreditCard,
    title: "Direct Owner Payment",
    detail: "bKash, Nagad, Bank Transfer, or Cash at Venue",
  },
  {
    icon: Clock,
    title: "Live Asia/Dhaka Slots",
    detail: "Real-time server availability with instant hold release",
  },
  {
    icon: ShieldCheck,
    title: "Admin-Verified Arenas",
    detail: "Every turf is inspected and approved before going live",
  },
] as const;

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Discover & Compare",
    description:
      "Browse admin-approved football turfs by neighborhood, BDT rate, FIFA grass, floodlights, and live map location.",
    icon: Search,
  },
  {
    step: "02",
    title: "Lock Your Match Slot",
    description:
      "Select your date and kickoff window. Our PostgreSQL booking engine locks the slot with a temporary hold so nobody can double-book it.",
    icon: CalendarCheck2,
  },
  {
    step: "03",
    title: "Pay Owner Directly",
    description:
      "Once the turf owner accepts, pay via bKash, Nagad, Bank Transfer, or Cash at Venue and submit your transaction reference.",
    icon: CreditCard,
  },
  {
    step: "04",
    title: "Confirmed for Kickoff",
    description:
      "The owner verifies receipt and confirms your unique match reference. Show up with your squad and play.",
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
      "Requests have configurable deadlines (initially 15 minutes for owner response and 15 minutes for customer payment after acceptance). If a deadline passes, the temporary hold automatically expires and the slot reopens immediately.",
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

  // Avoid duplicating already-featured arenas in the Recently Added shelf
  const featuredIds = new Set(data.featuredTurfs.map((t) => t.id));
  const distinctRecentTurfs = data.recentTurfs.filter(
    (t) => !featuredIds.has(t.id),
  );

  return (
    <>
      {/* Featured / Popular Venues */}
      <section
        id="venues"
        aria-labelledby="venues-title"
        className={`${SHELL} mt-12 scroll-mt-24 pb-16 lg:mt-16`}
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.16em] text-accent uppercase">
              <span className="h-[3px] w-5 rounded-full bg-lime" />
              Find your field
            </p>
            <h2
              id="venues-title"
              className="mt-2 font-display text-[clamp(2.5rem,4.5vw,4.1rem)] leading-[0.95] font-black italic tracking-[-0.02em] text-ink uppercase"
            >
              Featured arenas
            </h2>
            <p className="mt-2.5 max-w-xl text-sm text-muted">
              Administrator-verified football turfs across Bangladesh with
              transparent BDT rates and live slot holds.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={
                isCustomer
                  ? "/account/favorites"
                  : "/login?next=/account/favorites"
              }
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-control/80 bg-surface px-4 text-sm font-bold text-ink transition-all hover:border-accent hover:text-accent"
            >
              <Heart className="h-4 w-4 text-accent" aria-hidden="true" />
              Saved{favoriteIds.length > 0 ? ` (${favoriteIds.length})` : ""}
            </Link>
            <Link
              href="/turfs"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-accent/30 bg-violet-tint px-4 text-sm font-extrabold text-accent transition-all hover:bg-violet hover:text-white"
            >
              Explore all
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Quick Filter Pills */}
        <div
          aria-label="Quick venue filters"
          className="my-7 flex flex-wrap gap-2"
        >
          {QUICK_FILTERS.map((filter) => (
            <Link
              key={filter.label}
              href={filter.href}
              className={
                filter.active
                  ? "inline-flex min-h-10 items-center gap-2 rounded-full border border-lime bg-lime px-4 text-xs font-extrabold uppercase tracking-wider text-paper shadow-[0_6px_18px_rgba(216,255,75,0.2)] transition-all hover:bg-[#e5ff78]"
                  : "inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-xs font-bold uppercase tracking-wider text-muted transition-all hover:border-accent/60 hover:bg-raised hover:text-ink"
              }
            >
              {filter.label}
            </Link>
          ))}
        </div>

        {data.featuredTurfs.length > 0 ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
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
            <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-accent/25 bg-violet-tint text-accent">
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
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet px-5 text-sm font-bold text-white transition-colors hover:bg-violet-hover"
              >
                Explore Directory
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/owner-login"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-control bg-raised px-5 text-sm font-bold text-ink transition-colors hover:border-accent hover:text-accent"
              >
                Turf Owner Portal
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* Recently Added Turfs — only rendered when unique listings exist beyond Featured */}
      {distinctRecentTurfs.length > 0 ? (
        <section className="border-t border-line/80 bg-paper py-16">
          <div className={SHELL}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.16em] text-accent uppercase">
                  <span className="h-[3px] w-5 rounded-full bg-lime" />
                  Fresh on the pitch
                </p>
                <h2 className="mt-2 font-display text-[clamp(2.1rem,3.8vw,3.4rem)] leading-none font-black italic tracking-[-0.02em] text-ink uppercase">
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

            <div className="mt-7 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {distinctRecentTurfs.map((turf) => (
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
      <section className="border-t border-line/80 bg-paper py-16">
        <div className={SHELL}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.16em] text-accent uppercase">
                <span className="h-[3px] w-5 rounded-full bg-lime" />
                Verified player feedback
              </p>
              <h2 className="mt-2 font-display text-[clamp(2.1rem,3.8vw,3.4rem)] leading-none font-black italic tracking-[-0.02em] text-ink uppercase">
                Squad reviews
              </h2>
              <p className="mt-2 text-sm text-muted">
                Only players with completed, verified sessions can publish
                ratings and reviews.
              </p>
            </div>
          </div>

          {data.recentReviews.length > 0 ? (
            <div className="mt-7 grid gap-5 md:grid-cols-3">
              {data.recentReviews.map((review) => (
                <article
                  key={review.id}
                  className="flex flex-col rounded-2xl border border-line bg-surface p-6 transition-colors hover:border-accent/50"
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
                    <span className="font-mono text-[11px] font-medium text-muted">
                      {formatDhakaDateTime(review.createdAt, {
                        hour: undefined,
                        minute: undefined,
                      })}
                    </span>
                  </div>

                  <p className="mt-4 flex-1 text-sm leading-6 text-ink/90">
                    &ldquo;{review.comment ?? "Verified completed session rating."}&rdquo;
                  </p>

                  <div className="mt-5 flex items-center justify-between border-t border-line pt-3.5 text-xs">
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
            <div className="mt-7 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface/90 px-6 py-5 text-sm text-muted">
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-accent/25 bg-violet-tint text-accent">
                  <Star className="h-4 w-4" aria-hidden="true" />
                </span>
                <p>
                  Verified player reviews populate here automatically once
                  squads complete their booked sessions — zero unverified or
                  fake reviews.
                </p>
              </div>
              <Link
                href="/turfs"
                className="inline-flex items-center gap-1.5 rounded-xl border border-lime/35 bg-lime/10 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-lime transition-colors hover:bg-lime hover:text-paper"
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
      <div className="grid gap-6 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div
            key={idx}
            className="h-[380px] animate-pulse rounded-2xl border border-line bg-surface"
          />
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper text-ink">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>

      <main className="flex-1">
        {/* Cinematic Midnight Black & Electric Blue Stadium Hero */}
        <section
          aria-labelledby="hero-title"
          className="relative isolate overflow-hidden bg-[#04070f] text-white"
        >
          <Image
            src="/images/hero-turf.jpg"
            alt="Floodlit night football turf arena in Bangladesh"
            fill
            priority
            sizes="100vw"
            className="-z-20 h-full w-full scale-[1.05] object-cover object-center"
          />
          {/* Left-weighted Obsidian Black + Deep Championship Blue scrim */}
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[linear-gradient(95deg,rgba(4,7,15,0.97)_0%,rgba(7,14,32,0.84)_40%,rgba(7,16,38,0.36)_72%,rgba(5,8,15,0.2)_100%)] max-sm:bg-[linear-gradient(180deg,rgba(4,7,15,0.94)_0%,rgba(7,14,32,0.8)_60%,rgba(4,7,15,0.94)_100%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/3 -z-10 h-96 w-96 rounded-full bg-[#2563eb]/20 blur-[130px]"
          />

          <div
            className={`${SHELL} relative flex min-h-[540px] flex-col justify-center pt-14 pb-[118px] lg:min-h-[570px]`}
          >
            <div className="mb-6 flex flex-wrap items-center gap-2.5 sm:gap-3">
              <div className="inline-flex w-fit items-center gap-2 whitespace-nowrap rounded-full border border-accent/40 bg-[#071126]/90 px-3 py-1 text-[10px] font-bold tracking-[0.11em] text-accent uppercase backdrop-blur-md sm:gap-2.5 sm:px-4 sm:py-1.5 sm:text-xs sm:tracking-[0.14em]">
                <span className="relative flex size-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-lime" />
                </span>
                Bangladesh · Live Arena Network
              </div>

              <Link
                href="/owner-login"
                className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-violet/25 px-3.5 py-1.5 text-xs font-extrabold text-white backdrop-blur-md transition-all hover:border-accent hover:bg-violet"
              >
                <Building2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                Own a Turf? Open Owner Portal
                <ArrowRight className="h-3 w-3 text-lime" aria-hidden="true" />
              </Link>
            </div>

            <h1
              id="hero-title"
              className="font-display text-[clamp(3.3rem,13vw,7.6rem)] leading-[0.86] font-black italic tracking-[-0.025em] text-white uppercase drop-shadow-[0_12px_32px_rgba(0,0,0,0.7)]"
            >
              Book it.
              <br />
              <span className="bg-gradient-to-r from-accent via-[#7dd3fc] to-lime bg-clip-text text-transparent">
                Play it.
              </span>
            </h1>

            <p className="mt-6 max-w-[465px] text-base leading-relaxed text-[#d4e2f7] sm:text-lg">
              Discover FIFA-grade floodlit football turfs across Dhaka,
              Chattogram &amp; Sylhet. Lock real-time slots, pay owners
              directly, and step onto the pitch.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs font-semibold text-[#c4d5ef]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-lime" aria-hidden="true" />
                Zero double-booking holds
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                Live Asia/Dhaka slots
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-accent" aria-hidden="true" />
                Direct bKash, Nagad &amp; Cash
              </span>
            </div>

            <span
              aria-hidden="true"
              className="absolute right-12 bottom-[84px] hidden items-center gap-3 rounded-full border border-white/10 bg-paper/65 px-4 py-2 text-[11px] font-extrabold tracking-[0.16em] text-lime uppercase backdrop-blur-md lg:flex"
            >
              <span className="h-px w-7 bg-lime" />
              The city is your stadium
            </span>
          </div>
        </section>

        {/* Overlapping Liquid-Glass Command Search Dock */}
        <div className={`${SHELL} relative z-20 -mt-[54px]`}>
          <HeroSearchForm />
        </div>

        {/* Architectural 4-Pillar Trust Bar */}
        <section aria-label="Platform guarantees" className={`${SHELL} mt-8`}>
          <div className="grid gap-3 rounded-2xl border border-line/80 bg-surface/75 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-line/80 lg:p-5">
            {PLATFORM_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="flex items-start gap-3 px-1 py-1 lg:px-4 first:lg:pl-1"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-accent/20 bg-violet-tint text-accent">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-heading text-sm font-bold text-ink">
                      {pillar.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">
                      {pillar.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Live Database Sections: Featured, Recently Added & Verified Reviews */}
        <Suspense fallback={<MarketplaceSectionsSkeleton />}>
          <LiveMarketplaceSections />
        </Suspense>

        {/* How Booking Works — Architectural 4-Step Flow */}
        <section
          id="how-it-works"
          className="relative overflow-hidden border-y border-line/80 bg-surface py-16 sm:py-20"
        >
          <div
            aria-hidden="true"
            className="bg-pitch-grid pointer-events-none absolute inset-0 opacity-75"
          />
          <div className={`${SHELL} relative`}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.16em] text-accent uppercase">
                  <span className="h-[3px] w-5 rounded-full bg-lime" />
                  Simple &amp; transparent
                </p>
                <h2 className="mt-2 font-display text-[clamp(2.4rem,4.5vw,3.9rem)] leading-[0.95] font-black italic tracking-[-0.02em] text-ink uppercase">
                  From search to{" "}
                  <span className="text-lime">kickoff.</span>
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted">
                <span className="rounded-lg border border-line bg-paper px-3 py-1.5 text-ink">
                  bKash
                </span>
                <span className="rounded-lg border border-line bg-paper px-3 py-1.5 text-ink">
                  Nagad
                </span>
                <span className="rounded-lg border border-line bg-paper px-3 py-1.5 text-ink">
                  Bank Transfer
                </span>
                <span className="rounded-lg border border-accent/30 bg-violet-tint px-3 py-1.5 text-accent">
                  Cash at Venue
                </span>
              </div>
            </div>

            <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {HOW_IT_WORKS_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.step}
                    className="group relative flex flex-col rounded-2xl border border-line bg-paper/90 p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/55"
                  >
                    <div className="flex items-center justify-between">
                      <span className="grid size-11 place-items-center rounded-xl border border-accent/25 bg-violet-tint text-lime">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="font-display text-3xl font-black italic text-line transition-colors group-hover:text-accent/50">
                        {item.step}
                      </span>
                    </div>
                    <h3 className="mt-5 font-heading text-base font-bold text-ink">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted">
                      {item.description}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Popular Locations in Bangladesh */}
        <section id="popular-locations" className="bg-paper py-16 sm:py-20">
          <div className={SHELL}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.16em] text-accent uppercase">
                  <span className="h-[3px] w-5 rounded-full bg-lime" />
                  Explore by neighborhood
                </p>
                <h2 className="mt-2 font-display text-[clamp(2.2rem,4vw,3.5rem)] leading-none font-black italic tracking-[-0.02em] text-ink uppercase">
                  Popular football hubs
                </h2>
              </div>
              <Link
                href="/turfs?view=map"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-accent/35 bg-violet-tint px-4 text-xs font-extrabold uppercase tracking-wider text-accent transition-all hover:bg-violet hover:text-white"
              >
                <MapPin className="h-4 w-4" aria-hidden="true" />
                Open Interactive Map
              </Link>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {POPULAR_BD_LOCATIONS.map((loc) => (
                <Link
                  key={`${loc.city}-${loc.area}`}
                  href={`/turfs?city=${encodeURIComponent(loc.city)}&area=${encodeURIComponent(loc.area)}`}
                  className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/60 hover:bg-raised"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-heading text-base font-bold tracking-tight text-ink transition-colors group-hover:text-lime">
                      {loc.area}
                    </span>
                    <span className="rounded-lg border border-accent/25 bg-violet-tint px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-accent">
                      {loc.city}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-muted">
                    {loc.tagline}
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1 text-[11px] font-bold text-accent opacity-80 transition-opacity group-hover:opacity-100">
                    Browse slots
                    <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Facilities & Amenities */}
        <section className="border-t border-line/80 bg-surface/65 py-16">
          <div className={SHELL}>
            <div className="max-w-2xl">
              <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.16em] text-accent uppercase">
                <span className="h-[3px] w-5 rounded-full bg-lime" />
                Filter what matters
              </p>
              <h2 className="mt-2 font-display text-[clamp(2.1rem,3.6vw,3.2rem)] leading-none font-black italic tracking-[-0.02em] text-ink uppercase">
                Arena facilities &amp; gear
              </h2>
              <p className="mt-2 text-sm text-muted">
                Jump directly to venues equipped for high-intensity day or night
                matches.
              </p>
            </div>

            <div className="mt-7 flex flex-wrap gap-2.5">
              {TURF_FACILITY_OPTIONS.map((facility) => (
                <Link
                  key={facility.key}
                  href={`/turfs?facilities=${encodeURIComponent(facility.key)}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-control/80 bg-surface px-4 text-sm font-bold text-ink transition-all hover:border-lime hover:bg-lime hover:text-paper"
                >
                  <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  {facility.label}
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Turf Owner Partner Banner */}
        <section className={`${SHELL} py-16`}>
          <div className="relative overflow-hidden rounded-3xl border border-accent/35 bg-gradient-to-br from-[#081633] via-[#0b1326] to-[#05080f] p-8 shadow-[0_24px_64px_rgba(0,0,0,0.6)] sm:p-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-[#2563eb]/25 blur-[110px]"
            />
            <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
              <div className="max-w-2xl space-y-3">
                <span className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-violet/25 px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-accent">
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  For Football Turf Owners
                </span>
                <h2 className="font-display text-[clamp(2.2rem,4vw,3.5rem)] leading-[0.95] font-black italic tracking-[-0.02em] text-white uppercase">
                  Fill empty slots. Keep{" "}
                  <span className="text-lime">100% direct</span> payouts.
                </h2>
                <p className="text-sm leading-6 text-[#c5d6f0] sm:text-base">
                  Receive bKash, Nagad, Bank, or Cash directly from players with
                  zero gateway settlement delays, plus a free 1-click walk-in
                  slot calendar and automated commission ledger.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/owner-login"
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-lime px-6 text-sm font-extrabold text-paper shadow-[0_10px_28px_rgba(216,255,75,0.25)] transition-all hover:bg-[#e5ff78]"
                >
                  Open Owner Portal
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions */}
        <section
          id="faq"
          className="border-t border-line/80 bg-paper py-16 sm:py-20"
        >
          <div className="mx-auto w-full max-w-4xl px-5 sm:px-8">
            <div className="text-center">
              <p className="inline-flex items-center gap-2 text-xs font-extrabold tracking-[0.16em] text-accent uppercase">
                <span className="h-[3px] w-5 rounded-full bg-lime" />
                Need answers?
              </p>
              <h2 className="mt-2 font-display text-[clamp(2.2rem,4vw,3.4rem)] leading-none font-black italic tracking-[-0.02em] text-ink uppercase">
                Frequently asked questions
              </h2>
            </div>

            <div className="mt-9 space-y-3">
              {FAQ_ITEMS.map((item) => (
                <details
                  key={item.question}
                  className="group rounded-2xl border border-line bg-surface p-5 transition-all open:border-accent/55 open:bg-surface/95"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-heading text-sm font-bold text-ink sm:text-base">
                    <span>{item.question}</span>
                    <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-line bg-raised text-lg font-bold text-lime transition-transform duration-200 group-open:rotate-45 group-open:border-accent/40">
                      +
                    </span>
                  </summary>
                  <p className="mt-4 border-t border-line/70 pt-4 text-sm leading-6 text-muted">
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
