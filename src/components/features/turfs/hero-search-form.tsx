"use client";

import {
  Calendar,
  Check,
  ChevronDown,
  MapPin,
  Search,
  Sparkles,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { POPULAR_BD_LOCATIONS } from "@/lib/config/facilities";
import { cn } from "@/lib/utils/cn";

const AREA_OPTIONS = [
  { value: "", label: "Bangladesh · All areas", city: "All" },
  ...Array.from(
    new Set(POPULAR_BD_LOCATIONS.map((loc) => `${loc.area}|${loc.city}`)),
  ).map((entry) => {
    const [area, city] = entry.split("|");
    return { value: `${area}|${city}`, label: `${area}, ${city}`, city };
  }),
];

function SearchFieldContainer({
  label,
  icon,
  divider,
  children,
}: {
  label: string;
  icon: ReactNode;
  divider?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative flex min-w-0 items-center gap-3 rounded-xl bg-raised/85 px-3.5 py-2.5 lg:rounded-none lg:bg-transparent lg:px-4 lg:py-1.5",
        divider ? "lg:border-r lg:border-line/90" : "",
      )}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-accent/20 bg-violet-tint text-accent">
        {icon}
      </span>
      <div className="relative min-w-0 flex-1">
        <span className="block text-[10px] leading-4 font-extrabold uppercase tracking-[0.12em] text-muted">
          {label}
        </span>
        {children}
      </div>
    </div>
  );
}

export function HeroSearchForm() {
  const router = useRouter();
  const [areaValue, setAreaValue] = useState("");
  const [areaOpen, setAreaOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [playDate, setPlayDate] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedArea =
    AREA_OPTIONS.find((item) => item.value === areaValue) ?? AREA_OPTIONS[0];

  useEffect(() => {
    if (!areaOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setAreaOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setAreaOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [areaOpen]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (areaValue) {
      const [area, city] = areaValue.split("|");
      if (area) params.set("area", area);
      if (city) params.set("city", city);
    }
    if (keyword.trim()) {
      params.set("q", keyword.trim());
    }
    if (playDate) {
      params.set("date", playDate);
    }
    const qs = params.toString();
    router.push(qs ? `/turfs?${qs}` : "/turfs");
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="relative z-20 grid gap-2.5 rounded-2xl border border-line/90 bg-surface/92 p-3 shadow-[0_24px_64px_rgba(0,0,0,0.68)] ring-1 ring-inset ring-white/[0.06] backdrop-blur-xl sm:grid-cols-2 lg:grid-cols-[1.18fr_1.15fr_0.95fr_auto] lg:items-center lg:gap-0 lg:p-3.5"
    >
      {/* Custom Stadium Emerald Location Selector */}
      <div ref={dropdownRef} className="relative min-w-0">
        <SearchFieldContainer
          label="Location"
          icon={<MapPin className="h-[18px] w-[18px]" aria-hidden="true" />}
          divider
        >
          <button
            type="button"
            aria-label="Select location"
            aria-haspopup="listbox"
            aria-expanded={areaOpen}
            onClick={() => setAreaOpen((open) => !open)}
            className="flex h-8 w-full cursor-pointer items-center justify-between gap-2 text-left text-sm font-semibold text-ink focus:outline-none"
          >
            <span className="truncate">{selectedArea.label}</span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "h-4 w-4 shrink-0 text-muted transition-transform duration-150",
                areaOpen ? "rotate-180 text-accent" : "",
              )}
            />
          </button>
        </SearchFieldContainer>

        {areaOpen ? (
          <ul
            role="listbox"
            aria-label="Bangladesh areas"
            className="absolute left-0 right-0 z-40 mt-2.5 max-h-64 overflow-y-auto rounded-2xl border border-line bg-surface/95 p-1.5 shadow-[0_20px_48px_rgba(0,0,0,0.75)] backdrop-blur-xl"
          >
            {AREA_OPTIONS.map((option) => {
              const active = option.value === areaValue;
              return (
                <li key={option.value || "all"} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onClick={() => {
                      setAreaValue(option.value);
                      setAreaOpen(false);
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors",
                      active
                        ? "bg-violet-tint text-lime"
                        : "text-ink hover:bg-raised",
                    )}
                  >
                    <span className="truncate">{option.label}</span>
                    {active ? (
                      <Check className="h-4 w-4 shrink-0 text-lime" aria-hidden="true" />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>

      <SearchFieldContainer
        label="Venue or Turf"
        icon={<Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />}
        divider
      >
        <input
          type="search"
          aria-label="Search turf by name"
          placeholder="Bashundhara, Dhanmondi 7v7..."
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          className="h-8 w-full min-w-0 bg-transparent text-sm font-semibold text-ink placeholder:font-medium placeholder:text-muted/60 focus:outline-none"
        />
      </SearchFieldContainer>

      <SearchFieldContainer
        label="Play date"
        icon={<Calendar className="h-[18px] w-[18px]" aria-hidden="true" />}
      >
        <input
          type="date"
          aria-label="Preferred play date"
          value={playDate}
          onChange={(e) => setPlayDate(e.target.value)}
          className="h-8 w-full min-w-0 cursor-pointer bg-transparent text-sm font-semibold text-ink focus:outline-none"
        />
      </SearchFieldContainer>

      <button
        type="submit"
        className="inline-flex h-13 cursor-pointer items-center justify-center gap-2 rounded-xl bg-lime px-7 text-sm font-extrabold text-paper shadow-[0_10px_28px_rgba(216,255,75,0.28)] transition-all duration-200 hover:bg-[#e5ff78] active:scale-[0.98] sm:col-span-2 lg:col-span-1 lg:ml-4 lg:px-8"
      >
        <Search className="h-[18px] w-[18px]" aria-hidden="true" />
        Find a Turf
      </button>
    </form>
  );
}
