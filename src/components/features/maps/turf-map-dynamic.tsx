"use client";

import dynamic from "next/dynamic";

import type { MapTurfMarker } from "@/components/features/maps/turf-map";

const LazyTurfMap = dynamic(
  () => import("@/components/features/maps/turf-map").then((m) => m.TurfMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-80 w-full animate-pulse items-center justify-center rounded-2xl border border-line bg-surface text-xs font-semibold text-muted">
        Loading interactive map...
      </div>
    ),
  },
);

export type { MapTurfMarker };

export function TurfMapDynamic(props: {
  markers: MapTurfMarker[];
  heightClassName?: string;
  singleTurfMode?: boolean;
}) {
  return <LazyTurfMap {...props} />;
}
