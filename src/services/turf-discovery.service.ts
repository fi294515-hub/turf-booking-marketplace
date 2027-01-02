import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { BUSINESS_TIMEZONE_OFFSET } from "@/lib/config/constants";
import { mapPostgresError } from "@/lib/errors";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { getDhakaDateKey } from "@/lib/utils/datetime";
import type { TurfSearchQuery } from "@/lib/validators/turf-discovery";

export const PUBLIC_TURFS_CACHE_TAG = "public-turfs";

export interface PublicTurfSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  address: string;
  area: string;
  city: string;
  latitude: number;
  longitude: number;
  basePriceBdt: number;
  slotDurationMinutes: number;
  turfType: string | null;
  dimensions: string | null;
  isFeatured: boolean;
  averageRating: number;
  reviewCount: number;
  createdAt: string;
  primaryImageUrl: string | null;
  primaryImageAlt: string | null;
  facilities: { key: string; label: string }[];
}

export interface PublicTurfDetail extends PublicTurfSummary {
  contactPhone: string | null;
  rules: string | null;
  images: {
    id: string;
    publicUrl: string;
    altText: string | null;
    isPrimary: boolean;
    sortOrder: number;
  }[];
  operatingHours: {
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  }[];
  pricingRules: {
    id: string;
    dayOfWeek: number | null;
    startTime: string;
    endTime: string;
    priceBdt: number;
    label: string | null;
  }[];
  reviews: {
    id: string;
    rating: number;
    comment: string | null;
    ownerResponse: string | null;
    createdAt: string;
  }[];
}

export interface TimeSlotAvailability {
  startTime: string;
  endTime: string;
  slotStartIso: string;
  slotEndIso: string;
  priceBdt: number;
  available: boolean;
  unavailableReason: "booked" | "blocked" | "past" | null;
}

export interface HomepageReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  turfName: string;
  turfSlug: string;
  turfArea: string;
}

function parseTimeToMinutes(timeStr: string): number {
  const [hoursStr = "0", minutesStr = "0"] = timeStr.split(":");
  return Number(hoursStr) * 60 + Number(minutesStr);
}

function formatMinutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function sanitizeLikePattern(value: string): string {
  // Strict allowlist: Unicode letters (English + Bangla), digits, spaces, hyphens
  return value
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface RawTurfRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  address: string;
  area: string;
  city: string;
  latitude: number;
  longitude: number;
  base_price_bdt: number;
  slot_duration_minutes: number;
  turf_type: string | null;
  dimensions: string | null;
  is_featured: boolean;
  average_rating: number;
  review_count: number;
  created_at: string;
  turf_images: {
    public_url: string;
    alt_text: string | null;
    is_primary: boolean;
    sort_order: number;
  }[];
  turf_facilities: {
    facility_key: string;
    label: string;
  }[];
}

function mapTurfSummary(row: RawTurfRow): PublicTurfSummary {
  const sortedImages = [...(row.turf_images ?? [])].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return a.sort_order - b.sort_order;
  });

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    address: row.address,
    area: row.area,
    city: row.city,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    basePriceBdt: Number(row.base_price_bdt),
    slotDurationMinutes: row.slot_duration_minutes,
    turfType: row.turf_type,
    dimensions: row.dimensions,
    isFeatured: row.is_featured,
    averageRating: Number(row.average_rating),
    reviewCount: row.review_count,
    createdAt: row.created_at,
    primaryImageUrl: sortedImages[0]?.public_url ?? null,
    primaryImageAlt: sortedImages[0]?.alt_text ?? row.name,
    facilities: (row.turf_facilities ?? []).map((f) => ({
      key: f.facility_key,
      label: f.label,
    })),
  };
}

const TURF_SUMMARY_SELECT = `
  id,
  slug,
  name,
  description,
  address,
  area,
  city,
  latitude,
  longitude,
  base_price_bdt,
  slot_duration_minutes,
  turf_type,
  dimensions,
  is_featured,
  average_rating,
  review_count,
  created_at,
  turf_images (
    public_url,
    alt_text,
    is_primary,
    sort_order
  ),
  turf_facilities (
    facility_key,
    label
  )
`;

/**
 * Loads live public homepage sections strictly from approved, active database records.
 */
export async function getHomepageMarketplaceData(): Promise<{
  featuredTurfs: PublicTurfSummary[];
  recentTurfs: PublicTurfSummary[];
  recentReviews: HomepageReviewItem[];
  availableCities: string[];
}> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TURFS_CACHE_TAG);

  const supabase = createSupabasePublicClient();

  const [featuredRes, recentRes, reviewsRes, citiesRes] = await Promise.all([
    supabase
      .from("turfs")
      .select(TURF_SUMMARY_SELECT)
      .eq("approval_status", "approved")
      .eq("is_active", true)
      .eq("is_featured", true)
      .order("average_rating", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("turfs")
      .select(TURF_SUMMARY_SELECT)
      .eq("approval_status", "approved")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("reviews")
      .select(
        `
        id,
        rating,
        comment,
        created_at,
        turfs!inner (
          name,
          slug,
          area,
          approval_status,
          is_active
        )
      `,
      )
      .eq("moderation_status", "published")
      .eq("turfs.approval_status", "approved")
      .eq("turfs.is_active", true)
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("turfs")
      .select("city")
      .eq("approval_status", "approved")
      .eq("is_active", true),
  ]);

  if (featuredRes.error) throw mapPostgresError(featuredRes.error);
  if (recentRes.error) throw mapPostgresError(recentRes.error);
  if (reviewsRes.error) throw mapPostgresError(reviewsRes.error);
  if (citiesRes.error) throw mapPostgresError(citiesRes.error);

  const featuredTurfs = ((featuredRes.data ?? []) as unknown as RawTurfRow[]).map(
    mapTurfSummary,
  );
  const recentTurfs = ((recentRes.data ?? []) as unknown as RawTurfRow[]).map(
    mapTurfSummary,
  );

  const recentReviews: HomepageReviewItem[] = (reviewsRes.data ?? []).map((r) => {
    const turf = r.turfs as unknown as {
      name: string;
      slug: string;
      area: string;
    };
    return {
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.created_at,
      turfName: turf.name,
      turfSlug: turf.slug,
      turfArea: turf.area,
    };
  });

  const availableCities = Array.from(
    new Set((citiesRes.data ?? []).map((c) => c.city).filter(Boolean)),
  ).sort();

  return {
    featuredTurfs,
    recentTurfs,
    recentReviews,
    availableCities,
  };
}

/**
 * Searches and filters ONLY approved, active public turfs with server-side pagination.
 */
export async function searchApprovedTurfs(params: TurfSearchQuery): Promise<{
  items: PublicTurfSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TURFS_CACHE_TAG);

  const supabase = createSupabasePublicClient();

  let candidateIds: string[] | null = null;

  // Facility filter: require every requested facility key to exist on the turf
  if (params.facilities.length > 0) {
    const { data: facilityRows, error: facilityError } = await supabase
      .from("turf_facilities")
      .select("turf_id, facility_key")
      .in("facility_key", params.facilities);

    if (facilityError) throw mapPostgresError(facilityError);

    const turfFacilityCount = new Map<string, Set<string>>();
    for (const row of facilityRows ?? []) {
      const set = turfFacilityCount.get(row.turf_id) ?? new Set<string>();
      set.add(row.facility_key);
      turfFacilityCount.set(row.turf_id, set);
    }

    candidateIds = Array.from(turfFacilityCount.entries())
      .filter(([, keys]) => keys.size >= params.facilities.length)
      .map(([turfId]) => turfId);

    if (candidateIds.length === 0) {
      return {
        items: [],
        total: 0,
        page: params.page,
        pageSize: params.pageSize,
        totalPages: 0,
      };
    }
  }

  // Date/time operating-hours filter (Asia/Dhaka weekday).
  // Turfs without a custom turf_operating_hours row follow the default 06:00-23:00 window.
  let closedOrOutOfHoursTurfIds: string[] = [];
  if (params.date || params.time) {
    const targetDate = params.date ?? getDhakaDateKey();
    const weekday = new Date(
      `${targetDate}T12:00:00${BUSINESS_TIMEZONE_OFFSET}`,
    ).getUTCDay();
    const requestedMinutes = params.time ? parseTimeToMinutes(params.time) : null;
    const defaultWindowOpen =
      requestedMinutes === null ||
      (requestedMinutes >= 6 * 60 && requestedMinutes < 23 * 60);

    let hoursQuery = supabase
      .from("turf_operating_hours")
      .select("turf_id, open_time, close_time, is_closed")
      .eq("day_of_week", weekday);

    if (candidateIds) {
      hoursQuery = hoursQuery.in("turf_id", candidateIds);
    }

    const { data: hoursRows, error: hoursError } = await hoursQuery;
    if (hoursError) throw mapPostgresError(hoursError);

    if (!defaultWindowOpen) {
      // Requested time is outside the default 06:00-23:00 window; keep only turfs with explicit matching hours
      candidateIds = (hoursRows ?? [])
        .filter((row) => {
          if (row.is_closed) return false;
          const openMin = parseTimeToMinutes(row.open_time);
          const closeMin = parseTimeToMinutes(row.close_time);
          return requestedMinutes! >= openMin && requestedMinutes! < closeMin;
        })
        .map((row) => row.turf_id);

      if (candidateIds.length === 0) {
        return {
          items: [],
          total: 0,
          page: params.page,
          pageSize: params.pageSize,
          totalPages: 0,
        };
      }
    } else {
      // Exclude turfs explicitly marked closed or out-of-hours for that weekday
      closedOrOutOfHoursTurfIds = (hoursRows ?? [])
        .filter((row) => {
          if (row.is_closed) return true;
          if (requestedMinutes === null) return false;
          const openMin = parseTimeToMinutes(row.open_time);
          const closeMin = parseTimeToMinutes(row.close_time);
          return requestedMinutes < openMin || requestedMinutes >= closeMin;
        })
        .map((row) => row.turf_id);
    }
  }

  let query = supabase
    .from("turfs")
    .select(TURF_SUMMARY_SELECT, { count: "exact" })
    .eq("approval_status", "approved")
    .eq("is_active", true);

  if (candidateIds) {
    query = query.in("id", candidateIds);
  }

  if (closedOrOutOfHoursTurfIds.length > 0) {
    query = query.not(
      "id",
      "in",
      `(${closedOrOutOfHoursTurfIds.join(",")})`,
    );
  }

  if (params.q) {
    const clean = sanitizeLikePattern(params.q);
    if (clean) {
      query = query.or(
        `name.ilike.%${clean}%,area.ilike.%${clean}%,city.ilike.%${clean}%,address.ilike.%${clean}%`,
      );
    }
  }

  if (params.city) {
    query = query.ilike("city", `%${sanitizeLikePattern(params.city)}%`);
  }

  if (params.area) {
    query = query.ilike("area", `%${sanitizeLikePattern(params.area)}%`);
  }

  if (params.minPrice !== undefined) {
    query = query.gte("base_price_bdt", params.minPrice);
  }

  if (params.maxPrice !== undefined) {
    query = query.lte("base_price_bdt", params.maxPrice);
  }

  switch (params.sort) {
    case "price_asc":
      query = query.order("base_price_bdt", { ascending: true });
      break;
    case "price_desc":
      query = query.order("base_price_bdt", { ascending: false });
      break;
    case "rating_desc":
      query = query
        .order("average_rating", { ascending: false })
        .order("review_count", { ascending: false });
      break;
    case "newest":
      query = query.order("created_at", { ascending: false });
      break;
    case "popular":
    default:
      query = query
        .order("is_featured", { ascending: false })
        .order("review_count", { ascending: false })
        .order("average_rating", { ascending: false });
      break;
  }

  const from = (params.page - 1) * params.pageSize;
  const to = from + params.pageSize - 1;
  query = query.range(from, to);

  const { data, count, error } = await query;
  if (error) throw mapPostgresError(error);

  const total = count ?? 0;
  return {
    items: ((data ?? []) as unknown as RawTurfRow[]).map(mapTurfSummary),
    total,
    page: params.page,
    pageSize: params.pageSize,
    totalPages: total > 0 ? Math.ceil(total / params.pageSize) : 0,
  };
}

/**
 * Loads a single approved, active turf by slug along with gallery, operating hours,
 * pricing rules, facilities, and published reviews.
 */
export async function getApprovedTurfBySlug(
  slug: string,
): Promise<PublicTurfDetail | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TURFS_CACHE_TAG);

  const supabase = createSupabasePublicClient();

  const { data: turf, error } = await supabase
    .from("turfs")
    .select(
      `
      id,
      slug,
      name,
      description,
      address,
      area,
      city,
      latitude,
      longitude,
      contact_phone,
      turf_type,
      dimensions,
      rules,
      base_price_bdt,
      slot_duration_minutes,
      is_featured,
      average_rating,
      review_count,
      created_at,
      turf_images (
        id,
        public_url,
        alt_text,
        is_primary,
        sort_order
      ),
      turf_facilities (
        facility_key,
        label
      ),
      turf_operating_hours (
        day_of_week,
        open_time,
        close_time,
        is_closed
      ),
      turf_slots (
        id,
        day_of_week,
        start_time,
        end_time,
        price_bdt,
        label,
        is_active
      )
    `,
    )
    .eq("slug", slug)
    .eq("approval_status", "approved")
    .eq("is_active", true)
    .maybeSingle();

  if (error) throw mapPostgresError(error);
  if (!turf) return null;

  const { data: reviewsData, error: reviewsError } = await supabase
    .from("reviews")
    .select("id, rating, comment, owner_response, created_at")
    .eq("turf_id", turf.id)
    .eq("moderation_status", "published")
    .order("created_at", { ascending: false })
    .limit(20);

  if (reviewsError) throw mapPostgresError(reviewsError);

  const sortedImages = [...(turf.turf_images ?? [])]
    .sort((a, b) => {
      if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
      return a.sort_order - b.sort_order;
    })
    .map((img) => ({
      id: img.id,
      publicUrl: img.public_url,
      altText: img.alt_text,
      isPrimary: img.is_primary,
      sortOrder: img.sort_order,
    }));

  const operatingHours = [...(turf.turf_operating_hours ?? [])]
    .sort((a, b) => a.day_of_week - b.day_of_week)
    .map((h) => ({
      dayOfWeek: h.day_of_week,
      openTime: h.open_time.slice(0, 5),
      closeTime: h.close_time.slice(0, 5),
      isClosed: h.is_closed,
    }));

  const pricingRules = (turf.turf_slots ?? [])
    .filter((s) => s.is_active)
    .map((s) => ({
      id: s.id,
      dayOfWeek: s.day_of_week,
      startTime: s.start_time.slice(0, 5),
      endTime: s.end_time.slice(0, 5),
      priceBdt: Number(s.price_bdt),
      label: s.label,
    }));

  return {
    id: turf.id,
    slug: turf.slug,
    name: turf.name,
    description: turf.description,
    address: turf.address,
    area: turf.area,
    city: turf.city,
    latitude: Number(turf.latitude),
    longitude: Number(turf.longitude),
    contactPhone: turf.contact_phone,
    turfType: turf.turf_type,
    dimensions: turf.dimensions,
    rules: turf.rules,
    basePriceBdt: Number(turf.base_price_bdt),
    slotDurationMinutes: turf.slot_duration_minutes,
    isFeatured: turf.is_featured,
    averageRating: Number(turf.average_rating),
    reviewCount: turf.review_count,
    createdAt: turf.created_at,
    primaryImageUrl: sortedImages[0]?.publicUrl ?? null,
    primaryImageAlt: sortedImages[0]?.altText ?? turf.name,
    facilities: (turf.turf_facilities ?? []).map((f) => ({
      key: f.facility_key,
      label: f.label,
    })),
    images: sortedImages,
    operatingHours,
    pricingRules,
    reviews: (reviewsData ?? []).map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      ownerResponse: r.owner_response,
      createdAt: r.created_at,
    })),
  };
}

/**
 * Computes real-time server-verified slot availability for an approved turf on a Dhaka date.
 * Checks operating hours, pricing rules, active bookings, and blocked periods on the server
 * without exposing private customer or owner details.
 */
export async function getTurfDateAvailabilityPreview(
  turfId: string,
  dhakaDate: string,
  prefetchedTurf?: PublicTurfDetail,
): Promise<TimeSlotAvailability[]> {
  // Strictly UNCACHED live read — busy slots must never be served from stale cache
  const supabase = createSupabasePublicClient();

  const weekday = new Date(
    `${dhakaDate}T12:00:00${BUSINESS_TIMEZONE_OFFSET}`,
  ).getUTCDay();

  const dayStartIso = new Date(
    `${dhakaDate}T00:00:00${BUSINESS_TIMEZONE_OFFSET}`,
  ).toISOString();
  const dayEndIso = new Date(
    new Date(`${dhakaDate}T00:00:00${BUSINESS_TIMEZONE_OFFSET}`).getTime() +
      24 * 60 * 60 * 1000,
  ).toISOString();
  const nowIso = new Date().toISOString();

  let basePriceBdt: number;
  let slotDurationMinutes: number;
  let operating: {
    open_time: string;
    close_time: string;
    is_closed: boolean;
  } | null = null;
  let rules: {
    day_of_week: number | null;
    start_time: string;
    end_time: string;
    price_bdt: number;
  }[] = [];
  let busyWindows:
    | {
        starts_at: string;
        ends_at: string;
        source_type: string;
        expires_at: string | null;
      }[]
    | null = null;

  if (prefetchedTurf && prefetchedTurf.id === turfId) {
    // Fast path: reuse cached venue schedule/pricing metadata and run ONLY 1 live query
    basePriceBdt = prefetchedTurf.basePriceBdt;
    slotDurationMinutes = prefetchedTurf.slotDurationMinutes;
    const matchedHour = prefetchedTurf.operatingHours.find(
      (h) => h.dayOfWeek === weekday,
    );
    if (matchedHour) {
      operating = {
        open_time: matchedHour.openTime,
        close_time: matchedHour.closeTime,
        is_closed: matchedHour.isClosed,
      };
    }
    if (operating?.is_closed) {
      return [];
    }
    rules = prefetchedTurf.pricingRules
      .filter((r) => r.dayOfWeek === null || r.dayOfWeek === weekday)
      .map((r) => ({
        day_of_week: r.dayOfWeek,
        start_time: r.startTime,
        end_time: r.endTime,
        price_bdt: r.priceBdt,
      }));

    const { data, error: busyError } = await supabase
      .from("turf_busy_slots")
      .select("starts_at, ends_at, source_type, expires_at")
      .eq("turf_id", turfId)
      .lt("starts_at", dayEndIso)
      .gt("ends_at", dayStartIso)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`);

    if (busyError) throw mapPostgresError(busyError);
    busyWindows = data;
  } else {
    // Parallelized single-round-trip path when called without prefetched venue metadata
    const [turfRes, hoursRes, slotsRes, busyRes] = await Promise.all([
      supabase
        .from("turfs")
        .select(
          "id, base_price_bdt, slot_duration_minutes, approval_status, is_active",
        )
        .eq("id", turfId)
        .eq("approval_status", "approved")
        .eq("is_active", true)
        .maybeSingle(),
      supabase
        .from("turf_operating_hours")
        .select("open_time, close_time, is_closed")
        .eq("turf_id", turfId)
        .eq("day_of_week", weekday)
        .maybeSingle(),
      supabase
        .from("turf_slots")
        .select("day_of_week, start_time, end_time, price_bdt")
        .eq("turf_id", turfId)
        .eq("is_active", true),
      supabase
        .from("turf_busy_slots")
        .select("starts_at, ends_at, source_type, expires_at")
        .eq("turf_id", turfId)
        .lt("starts_at", dayEndIso)
        .gt("ends_at", dayStartIso)
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`),
    ]);

    if (turfRes.error) throw mapPostgresError(turfRes.error);
    if (!turfRes.data) return [];
    if (hoursRes.error) throw mapPostgresError(hoursRes.error);
    if (slotsRes.error) throw mapPostgresError(slotsRes.error);
    if (busyRes.error) throw mapPostgresError(busyRes.error);

    basePriceBdt = Number(turfRes.data.base_price_bdt);
    slotDurationMinutes = turfRes.data.slot_duration_minutes;
    operating = hoursRes.data;
    if (operating?.is_closed) {
      return [];
    }
    rules = (slotsRes.data ?? [])
      .filter((r) => r.day_of_week === null || r.day_of_week === weekday)
      .map((r) => ({
        day_of_week: r.day_of_week,
        start_time: r.start_time,
        end_time: r.end_time,
        price_bdt: Number(r.price_bdt),
      }));
    busyWindows = busyRes.data;
  }

  const openMinutes = operating
    ? parseTimeToMinutes(operating.open_time)
    : 6 * 60;
  const closeMinutes = operating
    ? parseTimeToMinutes(operating.close_time)
    : 23 * 60;
  const step = slotDurationMinutes || 60;

  const nowMs = Date.now();
  const activeWindows = (busyWindows ?? []).filter(
    (w) => !w.expires_at || new Date(w.expires_at).getTime() > nowMs,
  );

  const busyBookings = activeWindows
    .filter((w) => w.source_type === "booked")
    .map((w) => ({ slot_start: w.starts_at, slot_end: w.ends_at }));
  const blockedRanges = activeWindows
    .filter((w) => w.source_type === "blocked")
    .map((w) => ({ starts_at: w.starts_at, ends_at: w.ends_at }));

  const generated: TimeSlotAvailability[] = [];
  for (let startMin = openMinutes; startMin + step <= closeMinutes; startMin += step) {
    const endMin = startMin + step;
    const startTime = formatMinutesToTime(startMin);
    const endTime = formatMinutesToTime(endMin);

    const slotStartDate = new Date(
      `${dhakaDate}T${startTime}:00${BUSINESS_TIMEZONE_OFFSET}`,
    );
    const slotEndDate = new Date(
      `${dhakaDate}T${endTime}:00${BUSINESS_TIMEZONE_OFFSET}`,
    );
    const slotStartMs = slotStartDate.getTime();
    const slotEndMs = slotEndDate.getTime();

    const matchingRule = rules.find((r) => {
      const ruleStart = parseTimeToMinutes(r.start_time);
      const ruleEnd = parseTimeToMinutes(r.end_time);
      return startMin >= ruleStart && endMin <= ruleEnd;
    });

    const priceBdt = matchingRule ? Number(matchingRule.price_bdt) : basePriceBdt;

    let unavailableReason: TimeSlotAvailability["unavailableReason"] = null;
    if (slotStartMs <= nowMs) {
      unavailableReason = "past";
    } else if (
      blockedRanges.some(
        (b) =>
          new Date(b.starts_at).getTime() < slotEndMs &&
          new Date(b.ends_at).getTime() > slotStartMs,
      )
    ) {
      unavailableReason = "blocked";
    } else if (
      busyBookings.some(
        (b) =>
          new Date(b.slot_start).getTime() < slotEndMs &&
          new Date(b.slot_end).getTime() > slotStartMs,
      )
    ) {
      unavailableReason = "booked";
    }

    generated.push({
      startTime,
      endTime,
      slotStartIso: slotStartDate.toISOString(),
      slotEndIso: slotEndDate.toISOString(),
      priceBdt,
      available: unavailableReason === null,
      unavailableReason,
    });
  }

  return generated;
}
