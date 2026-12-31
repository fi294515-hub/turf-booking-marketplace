import { Compass, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { TurfMap, type MapTurfMarker } from "@/components/features/maps/turf-map";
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

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <p>
          Showing{" "}
          <span className="font-semibold text-slate-900">
            {results.items.length}
          </span>{" "}
          of{" "}
          <span className="font-semibold text-slate-900">{results.total}</span>{" "}
          approved {results.total === 1 ? "turf" : "turfs"}
        </p>
        <p className="text-xs text-slate-500">
          Only administrator-approved, active arenas are shown publicly.
        </p>
      </div>

      {view === "map" ? (
        <TurfMap markers={markers} heightClassName="h-[460px]" />
      ) : null}

      {results.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Compass
            className="mx-auto h-10 w-10 text-slate-400"
            aria-hidden="true"
          />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            No matching approved turfs found
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            Try clearing some filters or broadening your location search. New
            verified turfs appear here automatically once approved by the
            marketplace administrator.
          </p>
          <Link
            href="/turfs"
            className="mt-5 inline-flex items-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Reset all filters
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
          className="flex items-center justify-between border-t border-slate-200 pt-6"
        >
          <p className="text-xs text-slate-600">
            Page {results.page} of {results.totalPages}
          </p>
          <div className="flex gap-2">
            {results.page > 1 ? (
              <Link
                href={buildPageHref(results.page - 1)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Previous
              </Link>
            ) : null}
            {results.page < results.totalPages ? (
              <Link
                href={buildPageHref(results.page + 1)}
                className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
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
      <div className="h-28 animate-pulse rounded-2xl bg-white border border-slate-200" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-72 animate-pulse rounded-xl bg-white border border-slate-200"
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
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Suspense fallback={<PublicNavbar />}>
        <NavbarWithSession />
      </Suspense>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Find a Football Turf
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Compare verified football turfs by area, BDT price, facilities, and
              interactive map.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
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
