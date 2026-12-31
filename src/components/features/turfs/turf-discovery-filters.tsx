"use client";

import { Map as MapIcon, LayoutGrid, Search, SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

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
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(
      initialValues.minPrice ||
        initialValues.maxPrice ||
        initialValues.date ||
        initialValues.time ||
        initialValues.facilities.length > 0,
    ),
  );

  function pushSearch(overrides?: Partial<{ sort: TurfSortOption; view: "list" | "map" }>) {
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
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 space-y-4"
    >
      <div className="grid gap-3 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search
            className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search by turf name or address"
            placeholder="Search turf name or venue..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200"
          />
        </div>

        <input
          type="text"
          aria-label="City"
          placeholder="City (e.g. Dhaka)"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200 md:col-span-2"
        />

        <input
          type="text"
          aria-label="Area"
          placeholder="Area (e.g. Dhanmondi)"
          value={area}
          onChange={(e) => setArea(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200 md:col-span-3"
        />

        <div className="flex gap-2 md:col-span-3">
          <Button type="submit" className="flex-1">
            Search
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Filters
          </Button>
        </div>
      </div>

      {showAdvanced ? (
        <div className="space-y-4 border-t border-slate-200 pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700" htmlFor="minPrice">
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
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700" htmlFor="maxPrice">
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
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700" htmlFor="filterDate">
                Preferred date
              </label>
              <input
                id="filterDate"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700" htmlFor="filterTime">
                Preferred time
              </label>
              <input
                id="filterTime"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-700">Facilities</p>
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
                      "rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                      active
                        ? "border-emerald-700 bg-emerald-700 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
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

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <div className="flex items-center gap-2">
          <label htmlFor="sort-turfs" className="text-xs font-medium text-slate-600">
            Sort by:
          </label>
          <select
            id="sort-turfs"
            value={sort}
            onChange={(e) => {
              const nextSort = e.target.value as TurfSortOption;
              setSort(nextSort);
              pushSearch({ sort: nextSort });
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none"
          >
            <option value="popular">Most Popular</option>
            <option value="rating_desc">Highest Rated</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="newest">Recently Added</option>
          </select>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            onClick={() => pushSearch({ view: "list" })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer",
              initialValues.view === "list"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            List
          </button>
          <button
            type="button"
            onClick={() => pushSearch({ view: "map" })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer",
              initialValues.view === "map"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900",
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
