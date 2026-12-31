"use client";

import Image from "next/image";
import { useState } from "react";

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

  if (images.length === 0) {
    return (
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-line bg-pitch">
        <Image
          src="/images/turf-card-fallback.jpg"
          alt={`${turfName} preview arena`}
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 66vw"
          className="object-cover opacity-80"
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

  return (
    <div className="space-y-3">
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-line bg-pitch">
        <Image
          src={active.publicUrl}
          alt={active.altText ?? turfName}
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 66vw"
          className="object-cover"
        />
      </div>

      {images.length > 1 ? (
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
                "relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 transition-opacity cursor-pointer",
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
    </div>
  );
}
