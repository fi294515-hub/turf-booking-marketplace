"use client";

import "leaflet/dist/leaflet.css";

import { ExternalLink, Layers, MapPin, Navigation } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils/cn";
import { buildDirectionsUrl } from "@/lib/utils/maps";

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

const TILE_LAYERS = {
  street: {
    label: "Street",
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    fallbackUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
  },
  dark: {
    label: "Dark",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    fallbackUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
  },
} as const;

type MapStyleMode = keyof typeof TILE_LAYERS;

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

function buildPopupHtml(
  item: MapTurfMarker,
  singleTurfMode: boolean,
  variant: "dark" | "light",
): string {
  const safeName = escapeHtml(item.name);
  const safeArea = escapeHtml(`${item.area}, ${item.city}`);
  const safePrice = escapeHtml(item.priceLabel);
  const directionsUrl = escapeHtml(
    buildDirectionsUrl(item.latitude, item.longitude),
  );
  const titleColor = variant === "dark" ? "#f5f7ff" : "#0b0e16";
  const subColor = variant === "dark" ? "#b0b9ce" : "#343d53";
  const priceColor = variant === "dark" ? "#ddfc51" : "#6029ed";
  const linkColor = variant === "dark" ? "#c3adff" : "#6029ed";

  const detailsLink = singleTurfMode
    ? ""
    : `<a href="/turfs/${encodeURIComponent(item.slug)}" style="display:inline-block;font-size:12px;font-weight:700;color:${linkColor};text-decoration:none;margin-right:10px;">View Turf →</a>`;

  return `<div style="font-family:system-ui,sans-serif;min-width:185px;max-width:235px;">
    <strong style="display:block;font-size:13px;line-height:1.3;color:${titleColor};">${safeName}</strong>
    <span style="display:block;font-size:11.5px;color:${subColor};margin-top:3px;">${safeArea}</span>
    <span style="display:inline-block;font-size:12px;font-weight:800;color:${priceColor};margin-top:4px;">${safePrice}</span>
    <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
      ${detailsLink}
      <a href="${directionsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;font-size:11.5px;font-weight:700;color:${titleColor};text-decoration:underline;">Google Directions ↗</a>
    </div>
  </div>`;
}

function buildPinHtml(item: MapTurfMarker, isSelected: boolean): string {
  const safePrice = escapeHtml(item.priceLabel);
  const bg = isSelected ? "#ddfc51" : "#6029ed";
  const fg = isSelected ? "#0b0e16" : "#ffffff";
  const border = isSelected ? "#0b0e16" : "#c3adff";

  return `<div style="position:relative;transform:translate(-50%,-100%);display:inline-flex;flex-direction:column;align-items:center;pointer-events:auto;">
    <div style="background:${bg};color:${fg};border:2px solid ${border};border-radius:9999px;padding:3px 9px;font-size:11px;font-weight:800;font-family:system-ui,sans-serif;white-space:nowrap;box-shadow:0 6px 16px rgba(0,0,0,0.45);line-height:1.25;">
      ${safePrice}
    </div>
    <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${border};margin-top:-1px;"></div>
  </div>`;
}

export function TurfMap({
  markers,
  heightClassName = "h-80",
  singleTurfMode = false,
}: TurfMapProps) {
  const googleApiKey =
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ?? "";
  const containerRef = useRef<HTMLDivElement | null>(null);
  const leafletLibRef = useRef<typeof import("leaflet") | null>(null);
  const leafletMarkersRef = useRef<
    Map<string, { marker: import("leaflet").Marker; item: MapTurfMarker }>
  >(new Map());

  const [useLeafletFallback, setUseLeafletFallback] = useState(!googleApiKey);
  const [mapStyle, setMapStyle] = useState<MapStyleMode>("street");
  const [selectedMarker, setSelectedMarker] = useState<MapTurfMarker | null>(
    markers[0] ?? null,
  );
  const [mapReady, setMapReady] = useState(false);

  const engine: "google" | "leaflet" =
    googleApiKey && !useLeafletFallback ? "google" : "leaflet";

  const activeMarker =
    selectedMarker && markers.some((m) => m.id === selectedMarker.id)
      ? selectedMarker
      : (markers[0] ?? null);
  const activeMarkerId = activeMarker?.id ?? null;
  const activeMarkerIdRef = useRef<string | null>(activeMarkerId);
  useEffect(() => {
    activeMarkerIdRef.current = activeMarkerId;
  }, [activeMarkerId]);

  // Google Maps engine (activates automatically when NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is configured)
  useEffect(() => {
    if (engine !== "google" || !googleApiKey || !containerRef.current) return;

    let cancelled = false;

    void loadGoogleMapsScript(googleApiKey)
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
            infoWindow.setContent(
              buildPopupHtml(item, singleTurfMode, "light"),
            );
            infoWindow.open({ anchor: marker, map });
          });
        }

        if (!singleTurfMode && markers.length > 1) {
          map.fitBounds(bounds);
        }

        setMapReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setUseLeafletFallback(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [engine, googleApiKey, markers, singleTurfMode]);

  // Free interactive OpenStreetMap / CARTO Leaflet engine (zero API key required)
  useEffect(() => {
    if (engine !== "leaflet" || !containerRef.current) return;

    let cancelled = false;
    let mapInstance: import("leaflet").Map | null = null;
    const markerRegistry = leafletMarkersRef.current;

    void import("leaflet").then((L) => {
      if (cancelled || !containerRef.current) return;
      leafletLibRef.current = L;
      markerRegistry.clear();

      const center: [number, number] =
        markers.length > 0
          ? [markers[0].latitude, markers[0].longitude]
          : [DHAKA_CENTER.lat, DHAKA_CENTER.lng];

      const map = L.map(containerRef.current, {
        center,
        zoom: singleTurfMode ? 15 : 12,
        scrollWheelZoom: false,
        zoomControl: true,
      });
      mapInstance = map;

      const tileSpec = TILE_LAYERS[mapStyle];
      let switchedToOsmFallback = false;
      const primaryLayer = L.tileLayer(tileSpec.url, {
        attribution: tileSpec.attribution,
        maxZoom: 19,
        subdomains: "abcd",
      });

      primaryLayer.on("tileerror", () => {
        if (switchedToOsmFallback || cancelled) return;
        switchedToOsmFallback = true;
        L.tileLayer(tileSpec.fallbackUrl, {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
          maxZoom: 19,
        }).addTo(map);
      });

      primaryLayer.addTo(map);

      const boundsPoints: [number, number][] = [];

      for (const item of markers) {
        const coords: [number, number] = [item.latitude, item.longitude];
        boundsPoints.push(coords);

        const icon = L.divIcon({
          className: "turfbd-map-pin-wrapper",
          html: buildPinHtml(item, item.id === activeMarkerIdRef.current),
          iconSize: [0, 0],
          iconAnchor: [0, 0],
          popupAnchor: [0, -34],
        });

        const marker = L.marker(coords, {
          icon,
          title: item.name,
        }).addTo(map);

        marker.bindPopup(buildPopupHtml(item, singleTurfMode, "dark"), {
          maxWidth: 260,
        });

        marker.on("click", () => {
          setSelectedMarker(item);
        });

        markerRegistry.set(item.id, { marker, item });
      }

      if (!singleTurfMode && boundsPoints.length > 1) {
        map.fitBounds(L.latLngBounds(boundsPoints), {
          padding: [42, 42],
          maxZoom: 14,
        });
      }

      setMapReady(true);
    });

    return () => {
      cancelled = true;
      markerRegistry.clear();
      if (mapInstance) {
        mapInstance.remove();
        mapInstance = null;
      }
    };
  }, [engine, markers, singleTurfMode, mapStyle]);

  // Smoothly update active pin styling without rebuilding the map or closing open popups
  useEffect(() => {
    const L = leafletLibRef.current;
    if (engine !== "leaflet" || !L) return;

    for (const [id, entry] of leafletMarkersRef.current.entries()) {
      entry.marker.setIcon(
        L.divIcon({
          className: "turfbd-map-pin-wrapper",
          html: buildPinHtml(entry.item, id === activeMarkerId),
          iconSize: [0, 0],
          iconAnchor: [0, 0],
          popupAnchor: [0, -34],
        }),
      );
    }
  }, [engine, activeMarkerId]);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-line bg-surface">
        {/* Top map controls bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface/95 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-md bg-violet-tint text-accent">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="font-bold text-ink">
              {singleTurfMode
                ? "Venue Location Map"
                : `Interactive Turf Map (${markers.length} ${markers.length === 1 ? "arena" : "arenas"})`}
            </span>
          </div>

          {engine === "leaflet" ? (
            <div
              className="inline-flex items-center rounded-lg border border-line bg-paper p-0.5"
              role="group"
              aria-label="Map style"
            >
              {(["street", "dark"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setMapStyle(mode)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors",
                    mapStyle === mode
                      ? "bg-violet text-white"
                      : "text-muted hover:text-ink",
                  )}
                >
                  {mode === "street" ? (
                    <Layers className="h-3 w-3" aria-hidden="true" />
                  ) : null}
                  {TILE_LAYERS[mode].label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Interactive map canvas */}
        <div className="relative">
          <div
            ref={containerRef}
            className={cn(
              "turfbd-leaflet-map z-0 w-full bg-paper",
              heightClassName,
            )}
            aria-label="Interactive map of approved football turfs"
          />

          {!mapReady ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-paper/70 text-xs font-semibold text-muted">
              Loading interactive map...
            </div>
          ) : null}

          {mapReady && markers.length === 0 ? (
            <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-xl border border-line bg-paper/90 px-4 py-2.5 text-center text-xs text-muted backdrop-blur">
              No approved turf locations match your current filters.
            </div>
          ) : null}
        </div>
      </div>

      {/* Selected turf quick bar */}
      {activeMarker ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-xs">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold text-ink">{activeMarker.name}</p>
              <span className="font-extrabold text-lime">
                {activeMarker.priceLabel}
              </span>
            </div>
            <p className="mt-0.5 text-muted">
              {activeMarker.address} · {activeMarker.area}, {activeMarker.city}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!singleTurfMode ? (
              <Link
                href={`/turfs/${activeMarker.slug}`}
                className="inline-flex min-h-9 items-center rounded-lg border border-control bg-paper px-3 font-bold text-ink transition-colors hover:border-accent hover:text-accent"
              >
                Open Turf
              </Link>
            ) : null}
            <a
              href={buildDirectionsUrl(
                activeMarker.latitude,
                activeMarker.longitude,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-violet px-3.5 font-bold text-white transition-colors hover:bg-violet-hover"
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              Directions in Google Maps
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}
