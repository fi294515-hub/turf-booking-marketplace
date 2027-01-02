import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Phone,
  Ruler,
  ShieldCheck,
  Star,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { TurfMapDynamic } from "@/components/features/maps/turf-map-dynamic";
import { ReportReviewButton } from "@/components/features/reviews/report-review-button";
import { FavoriteToggleButton } from "@/components/features/turfs/favorite-toggle-button";
import { TurfAvailabilityPreview } from "@/components/features/turfs/turf-availability-preview";
import { TurfGallery } from "@/components/features/turfs/turf-gallery";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { Badge } from "@/components/ui/badge";
import { getServerIntegrationStatus } from "@/lib/config/env.server";
import { DAY_OF_WEEK_LABELS } from "@/lib/config/facilities";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime, getDhakaDateKey } from "@/lib/utils/datetime";
import { buildDirectionsUrl } from "@/lib/utils/maps";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getCurrentCustomerFavoriteIds } from "@/services/favorites.service";
import {
  getApprovedTurfBySlug,
  getTurfDateAvailabilityPreview,
  type PublicTurfDetail,
} from "@/services/turf-discovery.service";

export const metadata: Metadata = {
  title: "Turf Details",
};

async function NavbarWithSession() {
  const user = await getCurrentUserContext();
  return <PublicNavbar user={user} />;
}

async function TurfAvailabilityPanel({
  turf,
  todayDhaka,
  userRole,
  isAuthenticated,
  bookingServiceReady,
}: {
  turf: PublicTurfDetail;
  todayDhaka: string;
  userRole: "customer" | "owner" | "admin" | null;
  isAuthenticated: boolean;
  bookingServiceReady: boolean;
}) {
  const initialSlots = await getTurfDateAvailabilityPreview(
    turf.id,
    todayDhaka,
    turf,
  );
  return (
    <TurfAvailabilityPreview
      turfId={turf.id}
      slug={turf.slug}
      initialDate={todayDhaka}
      initialSlots={initialSlots}
      slotDurationMinutes={turf.slotDurationMinutes}
      isAuthenticated={isAuthenticated}
      userRole={userRole}
      bookingServiceReady={bookingServiceReady}
    />
  );
}

function AvailabilityCardSkeleton() {
  return (
    <div className="space-y-4 rounded-2xl border border-line bg-surface p-6">
      <div className="h-7 w-44 animate-pulse rounded-lg bg-raised" />
      <div className="flex gap-1.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-16 flex-1 animate-pulse rounded-xl bg-raised" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-raised" />
        ))}
      </div>
    </div>
  );
}

async function TurfDetailsContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const [turf, user, favoriteIds] = await Promise.all([
    getApprovedTurfBySlug(slug),
    getCurrentUserContext(),
    getCurrentCustomerFavoriteIds(),
  ]);

  if (!turf) {
    notFound();
  }

  const todayDhaka = getDhakaDateKey();
  const isSaved = favoriteIds.includes(turf.id);
  const isCustomer = user?.role === "customer";
  const bookingServiceReady = getServerIntegrationStatus().ready;
  const basePriceLabel = formatBdtFromPaisa(
    parseNumericStringToPaisa(turf.basePriceBdt.toFixed(2)),
  );

  return (
    <div className="space-y-8">
      {/* Breadcrumb & Header */}
      <div className="space-y-4">
        <Link
          href="/turfs"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-accent transition-colors hover:text-lime"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Explore Venues
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="lime">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Verified Turf
              </Badge>
              {turf.isFeatured ? <Badge variant="info">Featured</Badge> : null}
              {turf.turfType ? (
                <Badge variant="neutral">{turf.turfType}</Badge>
              ) : null}
            </div>

            <h1 className="font-display text-[clamp(2.2rem,4.5vw,3.6rem)] leading-none font-black italic tracking-[-0.04em] text-ink uppercase">
              {turf.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                {turf.address.toLowerCase().includes(turf.area.toLowerCase())
                  ? `${turf.address}, ${turf.city}`
                  : `${turf.address}, ${turf.area}, ${turf.city}`}
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                <Star
                  className="h-4 w-4 fill-star text-star"
                  aria-hidden="true"
                />
                {turf.reviewCount > 0
                  ? `${turf.averageRating.toFixed(1)} (${turf.reviewCount} reviews)`
                  : "New listing"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <FavoriteToggleButton
              turfId={turf.id}
              initialSaved={isSaved}
              isAuthenticatedCustomer={isCustomer}
              showLabel
            />
            <a
              href={buildDirectionsUrl(turf.latitude, turf.longitude)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-control bg-surface px-4 text-xs font-bold text-ink transition-colors hover:border-accent hover:text-accent"
            >
              Directions
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      {/* Main 2-column Grid */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left column: Gallery + Info + Map + Reviews */}
        <div className="min-w-0 space-y-7 lg:col-span-8">
          <TurfGallery turfName={turf.name} images={turf.images} />

          {/* About & Specs */}
          <section className="space-y-5 rounded-2xl border border-line bg-surface p-6">
            <div>
              <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
                About this venue
              </h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-muted">
                {turf.description}
              </p>
            </div>

            <dl className="grid gap-4 border-t border-line pt-5 text-sm sm:grid-cols-3">
              <div className="rounded-xl border border-line/70 bg-paper/70 p-3.5">
                <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Base Rate
                </dt>
                <dd className="mt-1 text-base font-extrabold text-lime">
                  {basePriceLabel}{" "}
                  <span className="text-xs font-normal text-muted">
                    / {turf.slotDurationMinutes} mins
                  </span>
                </dd>
              </div>
              <div className="rounded-xl border border-line/70 bg-paper/70 p-3.5">
                <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Dimensions &amp; Type
                </dt>
                <dd className="mt-1 flex items-center gap-1.5 font-bold text-ink">
                  <Ruler className="h-4 w-4 text-accent" aria-hidden="true" />
                  {turf.dimensions ?? turf.turfType ?? "Standard football turf"}
                </dd>
              </div>
              <div className="rounded-xl border border-line/70 bg-paper/70 p-3.5">
                <dt className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Facility Contact
                </dt>
                <dd className="mt-1 flex items-center gap-1.5 font-bold text-ink">
                  <Phone className="h-4 w-4 text-accent" aria-hidden="true" />
                  {turf.contactPhone ?? "Shared upon acceptance"}
                </dd>
              </div>
            </dl>
          </section>

          {/* Facilities */}
          <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
            <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
              Facilities &amp; amenities
            </h2>
            {turf.facilities.length > 0 ? (
              <ul className="grid gap-3 sm:grid-cols-2">
                {turf.facilities.map((facility) => (
                  <li
                    key={facility.key}
                    className="flex items-center gap-2.5 rounded-lg border border-line/60 bg-paper/60 px-3.5 py-2.5 text-sm font-semibold text-ink"
                  >
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-lime"
                      aria-hidden="true"
                    />
                    <span>{facility.label}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">
                Facility details have not been listed yet.
              </p>
            )}
          </section>

          {/* Operating Hours & Pricing Rules */}
          <section className="space-y-5 rounded-2xl border border-line bg-surface p-6">
            <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
              Operating hours &amp; pricing
            </h2>

            {turf.operatingHours.length > 0 ? (
              <div className="divide-y divide-line rounded-xl border border-line bg-paper/60">
                {turf.operatingHours.map((item) => (
                  <div
                    key={item.dayOfWeek}
                    className="flex items-center justify-between px-4 py-2.5 text-sm"
                  >
                    <span className="font-bold text-ink">
                      {DAY_OF_WEEK_LABELS[item.dayOfWeek]}
                    </span>
                    <span className="text-muted">
                      {item.isClosed
                        ? "Closed"
                        : `${item.openTime} – ${item.closeTime}`}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted">
                <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                Default daily operating window: 06:00 – 23:00 (Asia/Dhaka)
              </p>
            )}

            {turf.pricingRules.length > 0 ? (
              <div className="space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-accent">
                  Time-Period Pricing
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {turf.pricingRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between rounded-xl border border-line bg-paper/70 px-4 py-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-ink">
                          {rule.label ?? "Special Rate"}
                        </p>
                        <p className="mt-0.5 text-muted">
                          {rule.dayOfWeek !== null
                            ? `${DAY_OF_WEEK_LABELS[rule.dayOfWeek]} · `
                            : "Daily · "}
                          {rule.startTime}–{rule.endTime}
                        </p>
                      </div>
                      <span className="text-sm font-extrabold text-lime">
                        {formatBdtFromPaisa(
                          parseNumericStringToPaisa(rule.priceBdt.toFixed(2)),
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          {/* Rules & Policies */}
          {turf.rules ? (
            <section className="space-y-2 rounded-2xl border border-line bg-surface p-6">
              <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
                Venue rules &amp; policies
              </h2>
              <p className="whitespace-pre-line text-sm leading-6 text-muted">
                {turf.rules}
              </p>
            </section>
          ) : null}

          {/* Google Maps Location */}
          <section className="space-y-3">
            <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
              Location
            </h2>
            <TurfMapDynamic
              singleTurfMode
              heightClassName="h-72"
              markers={[
                {
                  id: turf.id,
                  slug: turf.slug,
                  name: turf.name,
                  area: turf.area,
                  city: turf.city,
                  address: turf.address,
                  latitude: turf.latitude,
                  longitude: turf.longitude,
                  priceLabel: basePriceLabel,
                },
              ]}
            />
          </section>

          {/* Reviews */}
          <section className="space-y-4 rounded-2xl border border-line bg-surface p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
                Verified player reviews ({turf.reviewCount})
              </h2>
              {turf.reviewCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-ink">
                  <Star
                    className="h-4 w-4 fill-star text-star"
                    aria-hidden="true"
                  />
                  {turf.averageRating.toFixed(1)} / 5
                </span>
              ) : null}
            </div>

            {turf.reviews.length > 0 ? (
              <div className="divide-y divide-line">
                {turf.reviews.map((review) => (
                  <article key={review.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs text-muted">
                      <div className="flex items-center gap-0.5">
                        {Array.from({ length: 5 }).map((_, idx) => (
                          <Star
                            key={idx}
                            className={
                              idx < review.rating
                                ? "h-3.5 w-3.5 fill-star text-star"
                                : "h-3.5 w-3.5 text-line"
                            }
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-3">
                        <span>
                          {formatDhakaDateTime(review.createdAt, {
                            hour: undefined,
                            minute: undefined,
                          })}
                        </span>
                        {user ? <ReportReviewButton reviewId={review.id} /> : null}
                      </div>
                    </div>
                    {review.comment ? (
                      <p className="mt-2.5 text-sm leading-6 text-ink/90">
                        {review.comment}
                      </p>
                    ) : null}
                    {review.ownerResponse ? (
                      <div className="mt-3 rounded-lg border border-line bg-paper p-3 text-xs text-muted">
                        <p className="font-bold text-accent">Owner response</p>
                        <p className="mt-1">{review.ownerResponse}</p>
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">
                No reviews yet. Players who complete a booking at this venue can
                share verified feedback.
              </p>
            )}
          </section>
        </div>

        {/* Right sticky column: Live Availability & Booking (streamed independently) */}
        <aside className="min-w-0 lg:col-span-4">
          <div className="lg:sticky lg:top-24">
            <Suspense fallback={<AvailabilityCardSkeleton />}>
              <TurfAvailabilityPanel
                turf={turf}
                todayDhaka={todayDhaka}
                isAuthenticated={Boolean(user)}
                userRole={user?.role ?? null}
                bookingServiceReady={bookingServiceReady}
              />
            </Suspense>
          </div>
        </aside>
      </div>
    </div>
  );
}

function TurfDetailSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-24 animate-pulse rounded-xl border border-line bg-surface" />
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="h-96 animate-pulse rounded-2xl border border-line bg-surface lg:col-span-8" />
        <div className="h-96 animate-pulse rounded-2xl border border-line bg-surface lg:col-span-4" />
      </div>
    </div>
  );
}

export default function TurfDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper text-ink">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>

      <main className="mx-auto w-full max-w-[1320px] min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8 lg:px-12">
        <Suspense fallback={<TurfDetailSkeleton />}>
          <TurfDetailsContent params={params} />
        </Suspense>
      </main>

      <PublicFooter />
    </div>
  );
}
