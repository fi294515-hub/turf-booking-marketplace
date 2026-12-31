"use client";

import { ExternalLink, MapPin, Navigation } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils/cn";

export interface MapTurfMarker {
  id: string;
  slug: string;
  name: string;
  area: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  priceLabel: string;
}

interface TurfMapProps {
  markers: MapTurfMarker[];
  heightClassName?: string;
  singleTurfMode?: boolean;
}

declare global {
  interface Window {
    google?: {
      maps: {
        Map: new (
          el: HTMLElement,
          opts: {
            center: { lat: number; lng: number };
            zoom: number;
            mapTypeControl?: boolean;
            streetViewControl?: boolean;
          },
        ) => {
          fitBounds: (bounds: unknown) => void;
        };
        Marker: new (opts: {
          position: { lat: number; lng: number };
          map: unknown;
          title: string;
        }) => {
          addListener: (event: string, cb: () => void) => void;
        };
        InfoWindow: new (opts?: { content?: string }) => {
          setContent: (content: string) => void;
          open: (opts: { anchor: unknown; map: unknown }) => void;
        };
        LatLngBounds: new () => {
          extend: (pos: { lat: number; lng: number }) => void;
        };
      };
    };
  }
}

const DHAKA_CENTER = { lat: 23.8103, lng: 90.4125 };

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.maps) return Promise.resolve();

  const existing = document.getElementById("google-maps-platform-sdk");
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () =>
        reject(new Error("Google Maps failed to load")),
      );
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.id = "google-maps-platform-sdk";
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Google Maps failed to load"));
    document.head.appendChild(script);
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function TurfMap({
  markers,
  heightClassName = "h-80",
  singleTurfMode = false,
}: TurfMapProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ?? "";
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [selectedMarker, setSelectedMarker] = useState<MapTurfMarker | null>(
    markers[0] ?? null,
  );

  useEffect(() => {
    if (!apiKey || !containerRef.current) return;

    let cancelled = false;

    void loadGoogleMapsScript(apiKey)
      .then(() => {
        if (cancelled || !containerRef.current || !window.google?.maps) return;

        const gmaps = window.google.maps;
        const center =
          markers.length > 0
            ? { lat: markers[0].latitude, lng: markers[0].longitude }
            : DHAKA_CENTER;

        const map = new gmaps.Map(containerRef.current, {
          center,
          zoom: singleTurfMode ? 15 : 12,
          mapTypeControl: false,
          streetViewControl: false,
        });

        const infoWindow = new gmaps.InfoWindow();
        const bounds = new gmaps.LatLngBounds();

        for (const item of markers) {
          const position = { lat: item.latitude, lng: item.longitude };
          bounds.extend(position);

          const marker = new gmaps.Marker({
            position,
            map,
            title: item.name,
          });

          marker.addListener("click", () => {
            setSelectedMarker(item);
            const safeName = escapeHtml(item.name);
            const safeArea = escapeHtml(`${item.area}, ${item.city}`);
            const safePrice = escapeHtml(item.priceLabel);
            infoWindow.setContent(
              `<div style="font-family:system-ui,sans-serif;padding:4px 2px;max-width:220px;">
                <strong style="display:block;font-size:13px;color:#0b0e16;">${safeName}</strong>
                <span style="display:block;font-size:12px;color:#343d53;margin-top:2px;">${safeArea} · ${safePrice}</span>
                <a href="/turfs/${encodeURIComponent(item.slug)}" style="display:inline-block;margin-top:6px;font-size:12px;font-weight:700;color:#6029ed;">View Turf Details →</a>
              </div>`,
            );
            infoWindow.open({ anchor: marker, map });
          });
        }

        if (!singleTurfMode && markers.length > 1) {
          map.fitBounds(bounds);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMapError("Google Maps could not be loaded right now.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [apiKey, markers, singleTurfMode]);

  if (!apiKey || mapError) {
    return (
      <div className="space-y-4 rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg bg-violet-tint text-accent">
              <MapPin className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-ink">
                Google Maps Locations
              </h3>
              <p className="text-xs text-muted">
                {mapError ??
                  "Interactive map activates when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is configured."}
              </p>
            </div>
          </div>

          {selectedMarker ? (
            <a
              href={buildDirectionsUrl(
                selectedMarker.latitude,
                selectedMarker.longitude,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-violet px-3.5 text-xs font-bold text-white hover:bg-violet-hover"
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              Get Directions
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : null}
        </div>

        {markers.length === 0 ? (
          <p className="rounded-xl border border-line bg-paper p-4 text-xs text-muted">
            No approved turf coordinates match your current filters.
          </p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line bg-paper">
            {markers.map((marker) => (
              <li
                key={marker.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div>
                  <Link
                    href={`/turfs/${marker.slug}`}
                    className="font-bold text-ink hover:text-lime"
                  >
                    {marker.name}
                  </Link>
                  <p className="text-muted">
                    {marker.area}, {marker.city} ({marker.latitude.toFixed(4)},{" "}
                    {marker.longitude.toFixed(4)})
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="font-extrabold text-lime">
                    {marker.priceLabel}
                  </span>
                  <a
                    href={buildDirectionsUrl(marker.latitude, marker.longitude)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-control bg-surface px-2.5 py-1 font-bold text-ink hover:border-accent hover:text-accent"
                  >
                    Directions
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div
        ref={containerRef}
        className={cn(
          "w-full overflow-hidden rounded-2xl border border-line bg-surface",
          heightClassName,
        )}
        aria-label="Interactive Google Map of approved football turfs"
      />
      {selectedMarker ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-xs">
          <div>
            <p className="font-bold text-ink">{selectedMarker.name}</p>
            <p className="text-muted">{selectedMarker.address}</p>
          </div>
          <div className="flex items-center gap-2">
            {!singleTurfMode ? (
              <Link
                href={`/turfs/${selectedMarker.slug}`}
                className="rounded-lg border border-control bg-paper px-3 py-1.5 font-bold text-ink hover:border-accent hover:text-accent"
              >
                Open Turf
              </Link>
            ) : null}
            <a
              href={buildDirectionsUrl(
                selectedMarker.latitude,
                selectedMarker.longitude,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet px-3 py-1.5 font-bold text-white hover:bg-violet-hover"
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              Directions in Google Maps
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}
