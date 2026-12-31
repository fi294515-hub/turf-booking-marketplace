import { BUSINESS_LOCALE, BUSINESS_TIMEZONE } from "@/lib/config/constants";

/**
 * Formats a UTC Date or ISO timestamp for display in Asia/Dhaka (UTC+6).
 */
export function formatDhakaDateTime(
  value: Date | string,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(BUSINESS_LOCALE, {
    timeZone: BUSINESS_TIMEZONE,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    ...options,
  }).format(date);
}

/**
 * Returns YYYY-MM-DD in Asia/Dhaka for business day reporting
 * (e.g., separating booking creation date vs scheduled session date).
 */
export function getDhakaDateKey(value: Date | string = new Date()): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    throw new Error("Unable to derive Asia/Dhaka date key");
  }

  return `${year}-${month}-${day}`;
}

/**
 * Converts an Asia/Dhaka calendar date (YYYY-MM-DD) into exact UTC start/end
 * ISO boundaries [startUtc, nextDayStartUtc) for safe PostgreSQL timestamp filtering.
 */
export function getDhakaDayUtcBounds(dhakaDateKey: string): {
  startUtc: string;
  endExclusiveUtc: string;
} {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dhakaDateKey)) {
    throw new Error(`Invalid YYYY-MM-DD date key: "${dhakaDateKey}"`);
  }

  const start = new Date(`${dhakaDateKey}T00:00:00+06:00`);
  const endExclusive = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  return {
    startUtc: start.toISOString(),
    endExclusiveUtc: endExclusive.toISOString(),
  };
}
