import { ArrowRight, MapPin, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { FavoriteToggleButton } from "@/components/features/turfs/favorite-toggle-button";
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
    <article className="group flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition-all duration-200 hover:border-accent/60 hover:shadow-[0_14px_32px_rgba(0,0,0,0.4)]">
      <div className="relative h-[195px] w-full overflow-hidden bg-pitch">
        <Image
          src={turf.primaryImageUrl ?? "/images/turf-card-fallback.jpg"}
          alt={turf.primaryImageAlt ?? `${turf.name} football turf`}
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-paper/70 to-transparent"
        />

        <div className="absolute top-3.5 left-3.5 flex flex-wrap gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-lime px-2.5 py-1.5 text-xs font-extrabold tracking-wide text-paper uppercase shadow-xs">
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="m12 7 4.8 3.5-1.9 5.5H9.1l-1.9-5.5L12 7Zm0 0V3m4.8 7.5 4-1.3M14.9 16l2.3 3.2M9.1 16l-2.3 3.2m.4-8.7-4-1.3" />
            </svg>
            {turf.turfType ?? "Football"}
          </span>
          {turf.isFeatured ? (
            <span className="inline-flex items-center rounded-md bg-[#e4dbff] px-2.5 py-1.5 text-xs font-extrabold tracking-wide text-paper uppercase shadow-xs">
              Featured
            </span>
          ) : null}
        </div>

        <div className="absolute top-2.5 right-2.5">
          <FavoriteToggleButton
            turfId={turf.id}
            initialSaved={isSaved}
            isAuthenticatedCustomer={isAuthenticatedCustomer}
          />
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={`/turfs/${turf.slug}`}
            className="font-display text-[24px] leading-tight font-bold tracking-[-0.03em] text-ink transition-colors hover:text-lime line-clamp-1"
          >
            {turf.name}
          </Link>
          <span className="inline-flex shrink-0 items-center gap-1 pt-0.5 text-sm font-bold text-ink">
            <Star
              className="h-3.5 w-3.5 fill-star text-star"
              aria-hidden="true"
            />
            <span>
              {turf.reviewCount > 0 ? turf.averageRating.toFixed(1) : "New"}
            </span>
            {turf.reviewCount > 0 ? (
              <span className="font-normal text-muted">
                ({turf.reviewCount})
              </span>
            ) : null}
          </span>
        </div>

        <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
          <MapPin className="h-4 w-4 shrink-0 text-control" aria-hidden="true" />
          <span className="line-clamp-1">
            {turf.area}, {turf.city}
          </span>
        </p>

        {turf.facilities.length > 0 ? (
          <div className="mt-3.5 flex flex-wrap gap-1.5">
            {turf.facilities.slice(0, 3).map((facility) => (
              <span
                key={facility.key}
                className="rounded-md border border-line/80 bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted"
              >
                {facility.label}
              </span>
            ))}
            {turf.facilities.length > 3 ? (
              <span className="rounded-md border border-line/80 bg-raised px-2 py-0.5 text-[11px] font-semibold text-accent">
                +{turf.facilities.length - 3}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 mt-4">
          <p className="text-sm text-muted">
            <strong className="text-lg font-extrabold text-ink">
              {priceLabel}
            </strong>{" "}
            / {turf.slotDurationMinutes}m
          </p>

          <Link
            href={`/turfs/${turf.slug}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-violet-tint px-3.5 text-sm font-extrabold text-accent transition-colors hover:bg-violet-tint-hover"
          >
            Book now
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
