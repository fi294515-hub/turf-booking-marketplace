import { Compass, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import {
  TurfMapDynamic,
  type MapTurfMarker,
} from "@/components/features/maps/turf-map-dynamic";
import { TurfCard } from "@/components/features/turfs/turf-card";
import { TurfDiscoveryFilters } from "@/components/features/turfs/turf-discovery-filters";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicNavbar } from "@/components/layout/public-navbar";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import {
  turfSearchQuerySchema,
  type TurfSortOption,
} from "@/lib/validators/turf-discovery";
import { getCurrentUserContext } from "@/services/auth-context.service";
import { getCurrentCustomerFavoriteIds } from "@/services/favorites.service";
import { searchApprovedTurfs } from "@/services/turf-discovery.service";

export const metadata: Metadata = {
  title: "Find a Turf",
  description:
    "Search and filter verified football turfs across Bangladesh by city, area, price in BDT, facilities, date, time, and interactive map.",
};

interface TurfsSearchParams {
  q?: string;
  city?: string;
  area?: string;
  minPrice?: string;
  maxPrice?: string;
  date?: string;
  time?: string;
  facilities?: string | string[];
  sort?: string;
  page?: string;
  view?: string;
}

async function NavbarWithSession() {
  const user = await getCurrentUserContext();
  return <PublicNavbar user={user} />;
}

async function TurfDiscoveryContent({
  searchParams,
}: {
  searchParams: Promise<TurfsSearchParams>;
}) {
  await connection();
  const raw = await searchParams;
  const rawFacilities = Array.isArray(raw.facilities)
    ? raw.facilities
    : raw.facilities
      ? raw.facilities.split(",")
      : [];
  const cleanFacilities = rawFacilities.map((f) => f.trim()).filter(Boolean);

  const parsedResult = turfSearchQuerySchema.safeParse({
    q: raw.q || undefined,
    city: raw.city || undefined,
    area: raw.area || undefined,
    minPrice: raw.minPrice || undefined,
    maxPrice: raw.maxPrice || undefined,
    date: raw.date || undefined,
    time: raw.time || undefined,
    facilities: cleanFacilities,
    sort: raw.sort || undefined,
    page: raw.page || undefined,
  });

  const query = parsedResult.success
    ? parsedResult.data
    : turfSearchQuerySchema.parse({});

  const view: "list" | "map" = raw.view === "map" ? "map" : "list";

  const [results, user, favoriteIds] = await Promise.all([
    searchApprovedTurfs(query),
    getCurrentUserContext(),
    getCurrentCustomerFavoriteIds(),
  ]);

  const favoriteSet = new Set(favoriteIds);
  const isCustomer = user?.role === "customer";

  const markers: MapTurfMarker[] = results.items.map((turf) => ({
    id: turf.id,
    slug: turf.slug,
    name: turf.name,
    area: turf.area,
    city: turf.city,
    address: turf.address,
    latitude: turf.latitude,
    longitude: turf.longitude,
    priceLabel: formatBdtFromPaisa(
      parseNumericStringToPaisa(turf.basePriceBdt.toFixed(2)),
    ),
  }));

  function buildPageHref(nextPage: number): string {
    const p = new URLSearchParams();
    if (query.q) p.set("q", query.q);
    if (query.city) p.set("city", query.city);
    if (query.area) p.set("area", query.area);
    if (query.minPrice !== undefined) p.set("minPrice", String(query.minPrice));
    if (query.maxPrice !== undefined) p.set("maxPrice", String(query.maxPrice));
    if (query.date) p.set("date", query.date);
    if (query.time) p.set("time", query.time);
    if (query.facilities.length > 0)
      p.set("facilities", query.facilities.join(","));
    if (query.sort !== "popular") p.set("sort", query.sort);
    if (view === "map") p.set("view", "map");
    if (nextPage > 1) p.set("page", String(nextPage));
    const qs = p.toString();
    return qs ? `/turfs?${qs}` : "/turfs";
  }

  const hasActiveFilters = Boolean(
    query.q ||
      query.city ||
      query.area ||
      query.minPrice !== undefined ||
      query.maxPrice !== undefined ||
      query.date ||
      query.time ||
      query.facilities.length > 0,
  );

  return (
    <div className="space-y-6">
      <TurfDiscoveryFilters
        initialValues={{
          q: query.q ?? "",
          city: query.city ?? "",
          area: query.area ?? "",
          minPrice: query.minPrice !== undefined ? String(query.minPrice) : "",
          maxPrice: query.maxPrice !== undefined ? String(query.maxPrice) : "",
          date: query.date ?? "",
          time: query.time ?? "",
          facilities: query.facilities,
          sort: query.sort as TurfSortOption,
          view,
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <p>
          Showing{" "}
          <span className="font-extrabold text-ink">{results.items.length}</span>{" "}
          of <span className="font-extrabold text-ink">{results.total}</span>{" "}
          approved {results.total === 1 ? "turf" : "turfs"}
        </p>
        <p className="text-xs text-control">
          Only administrator-approved, active arenas are shown publicly.
        </p>
      </div>

      {view === "map" ? (
        <TurfMapDynamic markers={markers} heightClassName="h-[460px]" />
      ) : null}

      {results.items.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-10 text-center sm:p-12">
          <div className="mx-auto grid size-14 place-items-center rounded-xl bg-violet-tint text-accent">
            <Compass className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-3xl font-black italic uppercase tracking-[-0.015em] text-ink">
            {hasActiveFilters
              ? "No matching arenas found"
              : "Verified arenas launching soon"}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">
            {hasActiveFilters
              ? "Try clearing some filters or broadening your location search. New verified turfs appear here automatically once approved."
              : "Only administrator-approved football turfs are listed publicly. New arenas will appear here as owners complete verification."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {hasActiveFilters ? (
              <Link
                href="/turfs"
                className="inline-flex min-h-11 items-center rounded-lg bg-violet px-5 text-sm font-bold text-white transition-colors hover:bg-violet-hover"
              >
                Reset all filters
              </Link>
            ) : (
              <>
                <Link
                  href="/"
                  className="inline-flex min-h-11 items-center rounded-lg bg-violet px-5 text-sm font-bold text-white transition-colors hover:bg-violet-hover"
                >
                  Back to homepage
                </Link>
                <Link
                  href="/owner-login"
                  className="inline-flex min-h-11 items-center rounded-lg border border-control bg-raised px-5 text-sm font-bold text-ink transition-colors hover:border-accent hover:text-accent"
                >
                  Turf Owner Portal
                </Link>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {results.items.map((turf) => (
            <TurfCard
              key={turf.id}
              turf={turf}
              isSaved={favoriteSet.has(turf.id)}
              isAuthenticatedCustomer={isCustomer}
            />
          ))}
        </div>
      )}

      {results.totalPages > 1 ? (
        <nav
          aria-label="Pagination"
          className="flex items-center justify-between border-t border-line pt-6"
        >
          <p className="text-xs font-semibold text-muted">
            Page {results.page} of {results.totalPages}
          </p>
          <div className="flex gap-2">
            {results.page > 1 ? (
              <Link
                href={buildPageHref(results.page - 1)}
                className="inline-flex min-h-10 items-center rounded-lg border border-control bg-surface px-4 text-xs font-bold text-ink hover:border-accent hover:text-accent"
              >
                Previous
              </Link>
            ) : null}
            {results.page < results.totalPages ? (
              <Link
                href={buildPageHref(results.page + 1)}
                className="inline-flex min-h-10 items-center rounded-lg bg-violet px-4 text-xs font-bold text-white hover:bg-violet-hover"
              >
                Next
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </div>
  );
}

function DiscoverySkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-28 animate-pulse rounded-2xl border border-line bg-surface" />
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-[340px] animate-pulse rounded-xl border border-line bg-surface"
          />
        ))}
      </div>
    </div>
  );
}

export default function TurfsPage({
  searchParams,
}: {
  searchParams: Promise<TurfsSearchParams>;
}) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-paper text-ink">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>

      <main className="mx-auto w-full max-w-[1320px] min-w-0 flex-1 space-y-6 px-4 py-8 sm:px-8 sm:py-10 lg:px-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-extrabold tracking-[0.16em] text-accent uppercase">
              <span className="h-[3px] w-5 rounded-full bg-lime" />
              Marketplace directory
            </p>
            <h1 className="mt-1.5 font-display text-[clamp(2.4rem,4.5vw,3.8rem)] leading-none font-black italic tracking-[-0.02em] text-ink uppercase">
              Explore venues
            </h1>
            <p className="mt-2 text-sm text-muted">
              Compare verified football turfs by area, BDT price, facilities,
              and interactive map.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-lime/40 bg-lime/10 px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wider text-lime">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Admin-Approved Listings Only
          </span>
        </div>

        <Suspense fallback={<DiscoverySkeleton />}>
          <TurfDiscoveryContent searchParams={searchParams} />
        </Suspense>
      </main>

      <PublicFooter />
    </div>
  );
}
