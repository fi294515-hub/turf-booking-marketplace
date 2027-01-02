"use client";

import { ChevronLeft, ChevronRight, Expand, Images, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils/cn";

interface GalleryImage {
  id: string;
  publicUrl: string;
  altText: string | null;
}

interface TurfGalleryProps {
  turfName: string;
  images: GalleryImage[];
}

export function TurfGallery({ turfName, images }: TurfGalleryProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const count = images.length;

  useEffect(() => {
    if (!lightboxOpen || count === 0) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setLightboxOpen(false);
      if (e.key === "ArrowRight") {
        setActiveIndex((prev) => (prev + 1) % count);
      }
      if (e.key === "ArrowLeft") {
        setActiveIndex((prev) => (prev - 1 + count) % count);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [lightboxOpen, count]);

  if (count === 0) {
    return (
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-line bg-pitch">
        <Image
          src="/images/turf-bashundhara.jpg"
          alt={`${turfName} preview arena`}
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 66vw"
          className="object-cover opacity-90"
        />
        <div className="absolute inset-0 flex items-end bg-gradient-to-t from-paper/90 via-paper/20 to-transparent p-5">
          <p className="text-xs font-semibold text-muted">
            Official venue photos for {turfName} will appear once uploaded by the
            turf owner.
          </p>
        </div>
      </div>
    );
  }

  const active = images[activeIndex] ?? images[0];
  const secondaryImages = images.slice(1, 3);

  function openLightboxAt(index: number) {
    setActiveIndex(index);
    setLightboxOpen(true);
  }

  return (
    <div className="w-full min-w-0 max-w-full space-y-3">
      {/* World-Class Airbnb / Playtomic Bento Photo Grid on Desktop */}
      {count >= 3 ? (
        <div className="grid gap-2.5 sm:grid-cols-12">
          <button
            type="button"
            onClick={() => openLightboxAt(0)}
            className="group relative aspect-[16/10] w-full cursor-pointer overflow-hidden rounded-2xl border border-line bg-pitch text-left sm:col-span-8 sm:aspect-auto sm:h-[380px]"
          >
            <Image
              src={images[0].publicUrl}
              alt={images[0].altText ?? turfName}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-paper/80 to-transparent"
            />
            <span className="absolute bottom-3.5 left-3.5 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-paper/80 px-3 py-1 text-xs font-bold text-ink backdrop-blur-md">
              <Expand className="h-3.5 w-3.5 text-lime" aria-hidden="true" />
              Click to expand
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2.5 sm:col-span-4 sm:grid-cols-1">
            {secondaryImages.map((image, idx) => {
              const realIdx = idx + 1;
              const isLastTile = idx === secondaryImages.length - 1;
              return (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => openLightboxAt(realIdx)}
                  className="group relative h-[135px] w-full cursor-pointer overflow-hidden rounded-2xl border border-line bg-pitch text-left sm:h-[185px]"
                >
                  <Image
                    src={image.publicUrl}
                    alt={image.altText ?? `${turfName} photo ${realIdx + 1}`}
                    fill
                    sizes="(max-width: 1024px) 50vw, 25vw"
                    className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.05]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-paper/65 via-transparent to-transparent"
                  />
                  {isLastTile ? (
                    <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-paper/85 px-3 py-1 text-[11px] font-bold text-ink backdrop-blur-md">
                      <Images className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      All {count} photos
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => openLightboxAt(activeIndex)}
            className="group relative aspect-[16/9] w-full cursor-pointer overflow-hidden rounded-2xl border border-line bg-pitch text-left"
          >
            <Image
              src={active.publicUrl}
              alt={active.altText ?? turfName}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 66vw"
              className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
            <span className="absolute right-3.5 bottom-3.5 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-paper/80 px-3 py-1 text-xs font-bold text-ink backdrop-blur-md">
              <Expand className="h-3.5 w-3.5 text-lime" aria-hidden="true" />
              View fullscreen
            </span>
          </button>

          {count > 1 ? (
            <div
              className="flex gap-2.5 overflow-x-auto pb-1"
              role="group"
              aria-label="Turf photo gallery thumbnails"
            >
              {images.map((image, idx) => (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-pressed={idx === activeIndex}
                  className={cn(
                    "relative h-16 w-24 shrink-0 cursor-pointer overflow-hidden rounded-xl border-2 transition-all",
                    idx === activeIndex
                      ? "border-lime opacity-100"
                      : "border-line opacity-65 hover:opacity-100",
                  )}
                >
                  <Image
                    src={image.publicUrl}
                    alt={image.altText ?? `${turfName} photo ${idx + 1}`}
                    fill
                    sizes="96px"
                    className="object-cover"
                  />
                </button>
              ))}
            </div>
          ) : null}
        </>
      )}

      {/* Fullscreen Lightbox Modal */}
      {lightboxOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${turfName} photo viewer`}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-paper/95 p-4 backdrop-blur-xl sm:p-8"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="relative flex w-full max-w-5xl flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-heading text-base font-bold text-ink">
                  {turfName}
                </p>
                <p className="text-xs text-muted">
                  Photo {activeIndex + 1} of {count}
                  {active.altText ? ` · ${active.altText}` : ""}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close photo viewer"
                onClick={() => setLightboxOpen(false)}
                className="grid size-10 cursor-pointer place-items-center rounded-xl border border-line bg-surface text-ink transition-colors hover:border-lime hover:text-lime"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
              <Image
                src={active.publicUrl}
                alt={active.altText ?? turfName}
                fill
                priority
                sizes="(max-width: 1200px) 100vw, 1024px"
                className="object-cover"
              />
              {count > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={() =>
                      setActiveIndex((prev) => (prev - 1 + count) % count)
                    }
                    className="absolute top-1/2 left-3 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-white/15 bg-paper/80 text-ink backdrop-blur-md transition-colors hover:border-lime hover:text-lime"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={() => setActiveIndex((prev) => (prev + 1) % count)}
                    className="absolute top-1/2 right-3 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-white/15 bg-paper/80 text-ink backdrop-blur-md transition-colors hover:border-lime hover:text-lime"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </>
              ) : null}
            </div>

            {count > 1 ? (
              <div className="flex justify-center gap-2 overflow-x-auto py-1">
                {images.map((image, idx) => (
                  <button
                    key={image.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={cn(
                      "relative h-14 w-22 shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 transition-all",
                      idx === activeIndex
                        ? "border-lime opacity-100"
                        : "border-line opacity-55 hover:opacity-100",
                    )}
                  >
                    <Image
                      src={image.publicUrl}
                      alt={image.altText ?? `${turfName} thumbnail ${idx + 1}`}
                      fill
                      sizes="88px"
                      className="object-cover"
                    />
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
