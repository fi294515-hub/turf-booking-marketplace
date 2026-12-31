"use client";

import { ImageIcon } from "lucide-react";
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
      <div className="flex aspect-[16/9] w-full flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-slate-500">
        <ImageIcon className="h-10 w-10 text-slate-400" aria-hidden="true" />
        <p className="mt-2 text-sm font-medium">
          Photos for {turfName} will appear once uploaded by the turf owner.
        </p>
      </div>
    );
  }

  const active = images[activeIndex] ?? images[0];

  return (
    <div className="space-y-3">
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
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
                  ? "border-emerald-700 opacity-100"
                  : "border-transparent opacity-70 hover:opacity-100",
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
