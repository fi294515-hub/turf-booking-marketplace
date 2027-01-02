"use client";

import {
  Calendar,
  Check,
  ChevronDown,
  Clock,
  LayoutGrid,
  Map as MapIcon,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { TURF_FACILITY_OPTIONS } from "@/lib/config/facilities";
import { cn } from "@/lib/utils/cn";
import type { TurfSortOption } from "@/lib/validators/turf-discovery";

interface TurfDiscoveryFiltersProps {
  initialValues: {
    q: string;
    city: string;
    area: string;
    minPrice: string;
    maxPrice: string;
    date: string;
    time: string;
    facilities: string[];
    sort: TurfSortOption;
    view: "list" | "map";
  };
}

const SORT_OPTIONS: readonly { value: TurfSortOption; label: string }[] = [
  { value: "popular", label: "Most Popular" },
  { value: "rating_desc", label: "Highest Rated" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "newest", label: "Recently Added" },
];

const INPUT_CLASS =
  "h-11 w-full rounded-xl border border-control/80 bg-paper px-3.5 text-sm font-medium text-ink placeholder:text-muted/60 transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25";

export function TurfDiscoveryFilters({
  initialValues,
}: TurfDiscoveryFiltersProps) {
  const router = useRouter();
  const [q, setQ] = useState(initialValues.q);
  const [city, setCity] = useState(initialValues.city);
  const [area, setArea] = useState(initialValues.area);
  const [minPrice, setMinPrice] = useState(initialValues.minPrice);
  const [maxPrice, setMaxPrice] = useState(initialValues.maxPrice);
  const [date, setDate] = useState(initialValues.date);
  const [time, setTime] = useState(initialValues.time);
  const [facilities, setFacilities] = useState<string[]>(
    initialValues.facilities,
  );
  const [sort, setSort] = useState<TurfSortOption>(initialValues.sort);
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);

  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(
      initialValues.minPrice ||
        initialValues.maxPrice ||
        initialValues.date ||
        initialValues.time ||
        initialValues.facilities.length > 0,
    ),
  );

  const activeSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === sort)?.label ?? "Most Popular";

  useEffect(() => {
    if (!sortOpen) return;
    function handleOutside(e: MouseEvent) {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSortOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [sortOpen]);

  function pushSearch(
    overrides?: Partial<{ sort: TurfSortOption; view: "list" | "map" }>,
  ) {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (city.trim()) params.set("city", city.trim());
    if (area.trim()) params.set("area", area.trim());
    if (minPrice.trim()) params.set("minPrice", minPrice.trim());
    if (maxPrice.trim()) params.set("maxPrice", maxPrice.trim());
    if (date.trim()) params.set("date", date.trim());
    if (time.trim()) params.set("time", time.trim());
    if (facilities.length > 0) params.set("facilities", facilities.join(","));

    const nextSort = overrides?.sort ?? sort;
    if (nextSort && nextSort !== "popular") params.set("sort", nextSort);

    const nextView = overrides?.view ?? initialValues.view;
    if (nextView === "map") params.set("view", "map");

    const qs = params.toString();
    router.push(qs ? `/turfs?${qs}` : "/turfs");
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    pushSearch();
  }

  function toggleFacility(key: string) {
    setFacilities((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  }

  function handleReset() {
    setQ("");
    setCity("");
    setArea("");
    setMinPrice("");
    setMaxPrice("");
    setDate("");
    setTime("");
    setFacilities([]);
    setSort("popular");
    router.push("/turfs");
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="relative z-20 space-y-4 rounded-2xl border border-line/90 bg-surface/92 p-4 shadow-[0_14px_38px_rgba(0,0,0,0.4)] ring-1 ring-inset ring-white/[0.04] backdrop-blur-md sm:p-5"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
        <div className="relative min-w-0 sm:col-span-2 lg:col-span-4">
          <Search
            className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-accent"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search by turf name or address"
            placeholder="Search turf name or venue..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className={cn(INPUT_CLASS, "pl-10")}
          />
        </div>

        <input
          type="text"
          aria-label="City"
          placeholder="City (Dhaka)"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className={cn(INPUT_CLASS, "min-w-0 lg:col-span-2")}
        />

        <input
          type="text"
          aria-label="Area"
          placeholder="Area (Dhanmondi)"
          value={area}
          onChange={(e) => setArea(e.target.value)}
          className={cn(INPUT_CLASS, "min-w-0 lg:col-span-2")}
        />

        <div className="flex min-w-0 gap-2 sm:col-span-2 lg:col-span-4">
          <Button type="submit" size="md" className="min-h-11 min-w-0 flex-1 px-3 sm:px-4">
            Search
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
            className={cn(
              "min-h-11 shrink-0 px-3 sm:px-4",
              showAdvanced
                ? "border-accent bg-violet-tint text-accent hover:bg-violet-tint-hover"
                : undefined,
            )}
          >
            <SlidersHorizontal
              className="h-4 w-4 shrink-0 text-accent"
              aria-hidden="true"
            />
            <span>Filters</span>
          </Button>
        </div>
      </div>

      {showAdvanced ? (
        <div className="space-y-4 border-t border-line pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <label
                className="text-xs font-bold uppercase tracking-wider text-muted"
                htmlFor="minPrice"
              >
                Min price (BDT ৳)
              </label>
              <input
                id="minPrice"
                type="number"
                min={0}
                step={100}
                placeholder="e.g. 1500"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label
                className="text-xs font-bold uppercase tracking-wider text-muted"
                htmlFor="maxPrice"
              >
                Max price (BDT ৳)
              </label>
              <input
                id="maxPrice"
                type="number"
                min={0}
                step={100}
                placeholder="e.g. 5000"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-1.5">
              <label
                className="text-xs font-bold uppercase tracking-wider text-muted"
                htmlFor="filterDate"
              >
                Preferred date
              </label>
              <div className="relative">
                <Calendar
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-accent"
                />
                <input
                  id="filterDate"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={cn(INPUT_CLASS, "pl-10")}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                className="text-xs font-bold uppercase tracking-wider text-muted"
                htmlFor="filterTime"
              >
                Preferred time
              </label>
              <div className="relative">
                <Clock
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-accent"
                />
                <input
                  id="filterTime"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className={cn(INPUT_CLASS, "pl-10")}
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">
              Facilities
            </p>
            <div className="flex flex-wrap gap-2">
              {TURF_FACILITY_OPTIONS.map((option) => {
                const active = facilities.includes(option.key);
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => toggleFacility(option.key)}
                    aria-pressed={active}
                    className={cn(
                      "min-h-9 rounded-full border px-3.5 text-xs font-bold transition-colors cursor-pointer",
                      active
                        ? "border-lime bg-lime text-paper"
                        : "border-control bg-paper text-ink hover:border-accent hover:text-accent",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-bold text-muted">Sort by:</span>

          {/* Custom Dark Sort Dropdown — Zero vertical misalignment */}
          <div ref={sortRef} className="relative">
            <button
              type="button"
              aria-label="Sort venues"
              aria-haspopup="listbox"
              aria-expanded={sortOpen}
              onClick={() => setSortOpen((open) => !open)}
              className="inline-flex h-9 min-w-[160px] cursor-pointer items-center justify-between gap-2 rounded-lg border border-control bg-paper px-3 text-xs font-bold text-ink transition-colors hover:border-accent focus:outline-none"
            >
              <span>{activeSortLabel}</span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "h-3.5 w-3.5 text-muted transition-transform duration-150",
                  sortOpen ? "rotate-180 text-accent" : "",
                )}
              />
            </button>

            {sortOpen ? (
              <ul
                role="listbox"
                aria-label="Sort options"
                className="absolute left-0 z-50 mt-1.5 w-48 rounded-xl border border-line bg-surface p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.85)] ring-1 ring-white/10"
              >
                {SORT_OPTIONS.map((option) => {
                  const active = option.value === sort;
                  return (
                    <li
                      key={option.value}
                      role="option"
                      aria-selected={active}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSort(option.value);
                          setSortOpen(false);
                          pushSearch({ sort: option.value });
                        }}
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-bold transition-colors",
                          active
                            ? "bg-violet-tint text-lime"
                            : "text-ink hover:bg-raised",
                        )}
                      >
                        <span>{option.label}</span>
                        {active ? (
                          <Check className="h-3.5 w-3.5 text-lime" aria-hidden="true" />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-bold text-muted transition-colors hover:bg-raised hover:text-ink cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>

        <div className="inline-flex rounded-lg border border-line bg-paper p-0.5">
          <button
            type="button"
            onClick={() => pushSearch({ view: "list" })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer",
              initialValues.view === "list"
                ? "bg-violet text-white"
                : "text-muted hover:text-ink",
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            List
          </button>
          <button
            type="button"
            onClick={() => pushSearch({ view: "map" })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer",
              initialValues.view === "map"
                ? "bg-violet text-white"
                : "text-muted hover:text-ink",
            )}
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Map
          </button>
        </div>
      </div>
    </form>
  );
}
