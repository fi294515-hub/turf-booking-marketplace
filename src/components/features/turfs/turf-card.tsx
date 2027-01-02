import { ArrowUpRight, MapPin, ShieldCheck, Star } from "lucide-react";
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

const FALLBACK_IMAGES = [
  "/images/turf-bashundhara.jpg",
  "/images/turf-dhanmondi.jpg",
  "/images/turf-uttara.jpg",
  "/images/turf-arena-clubhouse.jpg",
] as const;

function pickFallbackImage(slug: string): string {
  let hash = 0;
  for (let i = 0; i < slug.length; i++) {
    hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_IMAGES[hash % FALLBACK_IMAGES.length];
}

export function TurfCard({
  turf,
  isSaved,
  isAuthenticatedCustomer,
}: TurfCardProps) {
  const priceLabel = formatBdtFromPaisa(
    parseNumericStringToPaisa(turf.basePriceBdt.toFixed(2)),
  );
  const coverSrc = turf.primaryImageUrl ?? pickFallbackImage(turf.slug);

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-line/90 bg-surface shadow-[0_10px_30px_rgba(0,0,0,0.35)] ring-1 ring-inset ring-white/[0.04] transition-all duration-300 hover:-translate-y-1 hover:border-accent/55 hover:shadow-[0_22px_48px_rgba(0,0,0,0.55),0_0_28px_rgba(16,185,129,0.12)]">
      {/* Photorealistic Stadium Media Viewport */}
      <div className="relative h-[222px] w-full overflow-hidden bg-pitch">
        <Link
          href={`/turfs/${turf.slug}`}
          aria-label={`View ${turf.name}`}
          className="block h-full w-full"
        >
          <Image
            src={coverSrc}
            alt={turf.primaryImageAlt ?? `${turf.name} football turf`}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
          />
        </Link>

        {/* Top & bottom readability vignettes */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-paper/75 via-paper/20 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-surface via-paper/45 to-transparent"
        />

        {/* Top-left Format & Featured Pills */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-lime px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-paper uppercase shadow-md">
            <svg
              aria-hidden="true"
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="m12 7 4.8 3.5-1.9 5.5H9.1l-1.9-5.5L12 7Zm0 0V3m4.8 7.5 4-1.3M14.9 16l2.3 3.2M9.1 16l-2.3 3.2m.4-8.7-4-1.3" />
            </svg>
            {turf.turfType ?? "Football"}
          </span>
          {turf.isFeatured ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-accent/40 bg-paper/75 px-2.5 py-1 text-[11px] font-bold tracking-wide text-accent uppercase backdrop-blur-md">
              Featured
            </span>
          ) : null}
        </div>

        {/* Top-right Save Button */}
        <div className="absolute top-2.5 right-2.5">
          <FavoriteToggleButton
            turfId={turf.id}
            initialSaved={isSaved}
            isAuthenticatedCustomer={isAuthenticatedCustomer}
          />
        </div>

        {/* Bottom-left Floating Rating / Verified Glass Badge */}
        <div className="pointer-events-none absolute bottom-3 left-3.5 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-paper/80 px-2.5 py-1 text-xs font-bold text-ink backdrop-blur-md">
            <Star
              className="h-3.5 w-3.5 fill-star text-star"
              aria-hidden="true"
            />
            {turf.reviewCount > 0 ? (
              <>
                <span>{turf.averageRating.toFixed(1)}</span>
                <span className="font-normal text-muted">
                  ({turf.reviewCount})
                </span>
              </>
            ) : (
              <span className="text-accent">Verified Arena</span>
            )}
          </span>
        </div>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={`/turfs/${turf.slug}`}
            className="font-heading text-[19px] leading-snug font-bold tracking-[-0.02em] text-ink transition-colors group-hover:text-lime line-clamp-1"
          >
            {turf.name}
          </Link>
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-accent"
            aria-label="Admin-verified venue"
          />
        </div>

        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-accent/80" aria-hidden="true" />
          <span className="line-clamp-1">
            {turf.area}, {turf.city}
          </span>
        </p>

        {turf.facilities.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {turf.facilities.slice(0, 3).map((facility) => (
              <span
                key={facility.key}
                className="rounded-lg border border-line/80 bg-raised/85 px-2.5 py-1 text-[11px] font-semibold text-muted"
              >
                {facility.label}
              </span>
            ))}
            {turf.facilities.length > 3 ? (
              <span className="rounded-lg border border-accent/25 bg-violet-tint px-2.5 py-1 text-[11px] font-bold text-accent">
                +{turf.facilities.length - 3} more
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="mt-auto flex items-end justify-between gap-3 border-t border-line/80 pt-4 mt-5">
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
              Starting from
            </span>
            <p className="mt-0.5 flex items-baseline gap-1 text-xs text-muted">
              <strong className="font-heading text-xl font-bold tracking-tight text-ink">
                {priceLabel}
              </strong>
              <span>/ {turf.slotDurationMinutes}m</span>
            </p>
          </div>

          <Link
            href={`/turfs/${turf.slug}`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-accent/30 bg-violet-tint px-4 text-xs font-extrabold uppercase tracking-wider text-accent transition-all duration-200 group-hover:border-accent group-hover:bg-violet group-hover:text-white"
          >
            Check Slots
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
