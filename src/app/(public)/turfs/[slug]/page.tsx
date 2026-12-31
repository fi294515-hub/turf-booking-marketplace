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
import { Suspense } from "react";

import {
  TurfMap,
  buildDirectionsUrl,
} from "@/components/features/maps/turf-map";
import { ReportReviewButton } from "@/components/features/reviews/report-review-button";
import { FavoriteToggleButton } from "@/components/features/turfs/favorite-toggle-button";
import { TurfAvailabilityPreview } from "@/components/features/turfs/turf-availability-preview";
import { TurfGallery } from "@/components/features/turfs/turf-gallery";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { Badge } from "@/components/ui/badge";
import { DAY_OF_WEEK_LABELS } from "@/lib/config/facilities";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import { formatDhakaDateTime, getDhakaDateKey } from "@/lib/utils/datetime";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getCurrentCustomerFavoriteIds } from "@/services/favorites.service";
import {
  getApprovedTurfBySlug,
  getTurfDateAvailabilityPreview,
} from "@/services/turf-discovery.service";

export const metadata: Metadata = {
  title: "Turf Details",
};

async function NavbarWithSession() {
  const user = await getCurrentUserContext();
  return <PublicNavbar user={user} />;
}

async function TurfDetailsContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const turf = await getApprovedTurfBySlug(slug);

  if (!turf) {
    notFound();
  }

  const todayDhaka = getDhakaDateKey();
  const [initialSlots, user, favoriteIds] = await Promise.all([
    getTurfDateAvailabilityPreview(turf.id, todayDhaka),
    getCurrentUserContext(),
    getCurrentCustomerFavoriteIds(),
  ]);

  const isSaved = favoriteIds.includes(turf.id);
  const isCustomer = user?.role === "customer";
  const basePriceLabel = formatBdtFromPaisa(
    parseNumericStringToPaisa(turf.basePriceBdt.toFixed(2)),
  );

  return (
    <div className="space-y-8">
      {/* Breadcrumb & Header */}
      <div className="space-y-4">
        <Link
          href="/turfs"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Turf Directory
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Verified Turf
              </Badge>
              {turf.isFeatured ? <Badge variant="info">Featured</Badge> : null}
              {turf.turfType ? (
                <Badge variant="neutral">{turf.turfType}</Badge>
              ) : null}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {turf.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" />
                {turf.address}, {turf.area}, {turf.city}
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                <Star
                  className="h-4 w-4 fill-amber-400 text-amber-500"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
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
        <div className="space-y-8 lg:col-span-8">
          <TurfGallery turfName={turf.name} images={turf.images} />

          {/* About & Specs */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                About this Turf
              </h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">
                {turf.description}
              </p>
            </div>

            <dl className="grid gap-4 border-t border-slate-100 pt-5 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Base Rate
                </dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {basePriceLabel} / {turf.slotDurationMinutes} mins
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Dimensions &amp; Type
                </dt>
                <dd className="mt-1 flex items-center gap-1 font-medium text-slate-900">
                  <Ruler className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {turf.dimensions ?? turf.turfType ?? "Standard football turf"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Facility Contact
                </dt>
                <dd className="mt-1 flex items-center gap-1 font-medium text-slate-900">
                  <Phone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {turf.contactPhone ?? "Shared upon booking acceptance"}
                </dd>
              </div>
            </dl>
          </section>

          {/* Facilities */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">
              Facilities &amp; Amenities
            </h2>
            {turf.facilities.length > 0 ? (
              <ul className="grid gap-2.5 sm:grid-cols-2">
                {turf.facilities.map((facility) => (
                  <li
                    key={facility.key}
                    className="flex items-center gap-2 text-sm text-slate-700"
                  >
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                    <span>{facility.label}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">
                Facility details have not been listed yet.
              </p>
            )}
          </section>

          {/* Operating Hours & Pricing Rules */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
            <h2 className="text-lg font-semibold text-slate-900">
              Operating Hours &amp; Slot Pricing
            </h2>

            {turf.operatingHours.length > 0 ? (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {turf.operatingHours.map((item) => (
                  <div
                    key={item.dayOfWeek}
                    className="flex items-center justify-between px-4 py-2.5 text-sm"
                  >
                    <span className="font-medium text-slate-800">
                      {DAY_OF_WEEK_LABELS[item.dayOfWeek]}
                    </span>
                    <span className="text-slate-600">
                      {item.isClosed
                        ? "Closed"
                        : `${item.openTime} – ${item.closeTime}`}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="flex items-center gap-1.5 text-sm text-slate-600">
                <Clock className="h-4 w-4 text-slate-400" aria-hidden="true" />
                Default daily operating window: 06:00 – 23:00 (Asia/Dhaka)
              </p>
            )}

            {turf.pricingRules.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Time-Period Pricing
                </h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {turf.pricingRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {rule.label ?? "Special Rate"}
                        </p>
                        <p className="text-slate-600">
                          {rule.dayOfWeek !== null
                            ? `${DAY_OF_WEEK_LABELS[rule.dayOfWeek]} · `
                            : "Daily · "}
                          {rule.startTime}–{rule.endTime}
                        </p>
                      </div>
                      <span className="font-bold text-emerald-800">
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
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-2">
              <h2 className="text-lg font-semibold text-slate-900">
                Venue Rules &amp; Policies
              </h2>
              <p className="whitespace-pre-line text-sm leading-6 text-slate-600">
                {turf.rules}
              </p>
            </section>
          ) : null}

          {/* Google Maps Location */}
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-900">Location</h2>
            <TurfMap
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
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                Verified Player Reviews ({turf.reviewCount})
              </h2>
              {turf.reviewCount > 0 ? (
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900">
                  <Star
                    className="h-4 w-4 fill-amber-400 text-amber-500"
                    aria-hidden="true"
                  />
                  {turf.averageRating.toFixed(1)} / 5
                </span>
              ) : null}
            </div>

            {turf.reviews.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {turf.reviews.map((review) => (
                  <article key={review.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <div className="flex items-center gap-0.5">
                        {Array.from({ length: 5 }).map((_, idx) => (
                          <Star
                            key={idx}
                            className={
                              idx < review.rating
                                ? "h-3.5 w-3.5 fill-amber-400 text-amber-500"
                                : "h-3.5 w-3.5 text-slate-200"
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
                      <p className="mt-2 text-sm leading-6 text-slate-700">
                        {review.comment}
                      </p>
                    ) : null}
                    {review.ownerResponse ? (
                      <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                        <p className="font-semibold text-slate-900">
                          Owner response
                        </p>
                        <p className="mt-1">{review.ownerResponse}</p>
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                No reviews yet. Customers who complete a booking at this venue
                can share verified feedback.
              </p>
            )}
          </section>
        </div>

        {/* Right sticky column: Live Availability & Booking Preview */}
        <aside className="lg:col-span-4">
          <div className="lg:sticky lg:top-24">
            <TurfAvailabilityPreview
              turfId={turf.id}
              slug={turf.slug}
              initialDate={todayDhaka}
              initialSlots={initialSlots}
              slotDurationMinutes={turf.slotDurationMinutes}
              isAuthenticated={Boolean(user)}
              userRole={user?.role ?? null}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}

function TurfDetailSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-24 animate-pulse rounded-xl bg-white border border-slate-200" />
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="h-96 animate-pulse rounded-2xl bg-white border border-slate-200 lg:col-span-8" />
        <div className="h-96 animate-pulse rounded-2xl bg-white border border-slate-200 lg:col-span-4" />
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
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <Suspense fallback={<TurfDetailSkeleton />}>
          <TurfDetailsContent params={params} />
        </Suspense>
      </main>

      <PublicFooter />
    </div>
  );
}
