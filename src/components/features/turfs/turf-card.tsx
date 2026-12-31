import { MapPin, Star, Clock, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { FavoriteToggleButton } from "@/components/features/turfs/favorite-toggle-button";
import { Badge } from "@/components/ui/badge";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import type { PublicTurfSummary } from "@/services/turf-discovery.service";

interface TurfCardProps {
  turf: PublicTurfSummary;
  isSaved: boolean;
  isAuthenticatedCustomer: boolean;
}

export function TurfCard({
  turf,
  isSaved,
  isAuthenticatedCustomer,
}: TurfCardProps) {
  const priceLabel = formatBdtFromPaisa(
    parseNumericStringToPaisa(turf.basePriceBdt.toFixed(2)),
  );

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs transition-shadow hover:shadow-md">
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
        {turf.primaryImageUrl ? (
          <Image
            src={turf.primaryImageUrl}
            alt={turf.primaryImageAlt ?? turf.name}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-emerald-950/5 px-4 text-center">
            <ShieldCheck
              className="h-8 w-8 text-emerald-700/60"
              aria-hidden="true"
            />
            <span className="mt-1.5 text-xs font-medium text-slate-500">
              Verified Turf Arena
            </span>
          </div>
        )}

        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {turf.isFeatured ? <Badge variant="success">Featured</Badge> : null}
          {turf.turfType ? <Badge variant="neutral">{turf.turfType}</Badge> : null}
        </div>

        <div className="absolute top-3 right-3">
          <FavoriteToggleButton
            turfId={turf.id}
            initialSaved={isSaved}
            isAuthenticatedCustomer={isAuthenticatedCustomer}
          />
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={`/turfs/${turf.slug}`}
            className="text-base font-semibold text-slate-900 hover:text-emerald-700 line-clamp-1"
          >
            {turf.name}
          </Link>
          <div className="flex shrink-0 items-center gap-1 text-xs font-semibold text-slate-800">
            <Star
              className="h-3.5 w-3.5 fill-amber-400 text-amber-500"
              aria-hidden="true"
            />
            <span>
              {turf.reviewCount > 0 ? turf.averageRating.toFixed(1) : "New"}
            </span>
            {turf.reviewCount > 0 ? (
              <span className="font-normal text-slate-500">
                ({turf.reviewCount})
              </span>
            ) : null}
          </div>
        </div>

        <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="line-clamp-1">
            {turf.area}, {turf.city}
          </span>
        </p>

        {turf.facilities.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {turf.facilities.slice(0, 3).map((facility) => (
              <span
                key={facility.key}
                className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
              >
                {facility.label}
              </span>
            ))}
            {turf.facilities.length > 3 ? (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                +{turf.facilities.length - 3} more
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="mt-auto flex items-end justify-between border-t border-slate-100 pt-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
              Starting from
            </p>
            <p className="text-lg font-bold text-slate-900">
              {priceLabel}
              <span className="ml-1 inline-flex items-center gap-0.5 text-xs font-normal text-slate-500">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {turf.slotDurationMinutes}m
              </span>
            </p>
          </div>

          <Link
            href={`/turfs/${turf.slug}`}
            className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
          >
            View Turf
          </Link>
        </div>
      </div>
    </article>
  );
}
