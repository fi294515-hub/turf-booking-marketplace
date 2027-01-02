"use client";

import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import type { TimeSlotAvailability } from "@/services/turf-discovery.service";
import type { UserRole } from "@/types/domain";

interface TurfAvailabilityPreviewProps {
  turfId: string;
  slug: string;
  initialDate: string;
  initialSlots: TimeSlotAvailability[];
  slotDurationMinutes: number;
  isAuthenticated: boolean;
  userRole?: UserRole | null;
  bookingServiceReady?: boolean;
}

const UNAVAILABLE_LABELS: Record<
  NonNullable<TimeSlotAvailability["unavailableReason"]>,
  string
> = {
  booked: "Reserved",
  blocked: "Blocked",
  past: "Passed",
};

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function buildQuickDates(startDateStr: string, days = 7) {
  const [y, m, d] = startDateStr.split("-").map(Number);
  if (!y || !m || !d) return [];
  const baseUtc = Date.UTC(y, m - 1, d);
  return Array.from({ length: days }).map((_, offset) => {
    const dt = new Date(baseUtc + offset * 86_400_000);
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(dt.getUTCDate()).padStart(2, "0");
    return {
      iso: `${yyyy}-${mm}-${dd}`,
      weekday: offset === 0 ? "Today" : WEEKDAY_SHORT[dt.getUTCDay()],
      dayNum: String(dt.getUTCDate()),
      month: MONTH_SHORT[dt.getUTCMonth()],
    };
  });
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `bk-${crypto.randomUUID()}`;
  }
  return `bk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function TurfAvailabilityPreview({
  turfId,
  slug,
  initialDate,
  initialSlots,
  slotDurationMinutes,
  isAuthenticated,
  userRole,
  bookingServiceReady = true,
}: TurfAvailabilityPreviewProps) {
  const router = useRouter();
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [slots, setSlots] = useState<TimeSlotAvailability[]>(initialSlots);
  const [selectedSlotIso, setSelectedSlotIso] = useState<string | null>(null);
  const [customerNotes, setCustomerNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());

  const quickDates = useMemo(() => buildQuickDates(initialDate, 7), [initialDate]);
  const openCount = useMemo(
    () => slots.filter((s) => s.available).length,
    [slots],
  );

  const fetchSlots = useCallback(
    async (date: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return;
      }
      setLoading(true);
      setError(null);
      setSelectedSlotIso(null);
      idempotencyKeyRef.current = generateIdempotencyKey();
      try {
        const res = await fetch(
          `/api/turfs/${encodeURIComponent(slug)}/availability?date=${encodeURIComponent(date)}`,
          { cache: "no-store" },
        );
        const payload = await res.json();
        if (!res.ok) {
          setError(payload?.error?.message ?? "Failed to load availability.");
          setSlots([]);
          return;
        }
        setSlots(payload.data?.slots ?? []);
      } catch {
        setError("Network error while checking server availability.");
      } finally {
        setLoading(false);
      }
    },
    [slug],
  );

  function handleDateChange(nextDate: string) {
    setSelectedDate(nextDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      return;
    }
    void fetchSlots(nextDate);
  }

  const selectedSlot = slots.find((s) => s.slotStartIso === selectedSlotIso);

  async function handleSubmitBooking() {
    if (!selectedSlot) return;
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turfId,
          sessionDate: selectedDate,
          slotStart: selectedSlot.slotStartIso,
          slotEnd: selectedSlot.slotEndIso,
          idempotencyKey: idempotencyKeyRef.current,
          customerNotes: customerNotes.trim() || undefined,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        setError(
          payload?.error?.message ?? "Unable to submit booking request.",
        );
        if (response.status === 409) {
          void fetchSlots(selectedDate);
        }
        return;
      }

      const ref: string = payload?.data?.bookingReference ?? "";
      router.push(
        ref
          ? `/account/bookings?created=${encodeURIComponent(ref)}`
          : "/account/bookings",
      );
      router.refresh();
    } catch {
      setError("Network error submitting booking request. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 rounded-2xl border border-line bg-surface p-4 shadow-[0_18px_48px_rgba(0,0,0,0.45)] ring-1 ring-inset ring-white/[0.05] sm:p-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-2xl font-black italic uppercase tracking-tight text-ink">
              Pick your slot
            </h2>
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-accent/35 bg-violet-tint px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-accent">
              <span className="size-1.5 rounded-full bg-lime" />
              {openCount} open
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {slotDurationMinutes}-min slots · Live server locks (Asia/Dhaka)
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchSlots(selectedDate)}
          disabled={loading}
          className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-control/80 bg-paper px-3 text-xs font-bold text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", loading ? "animate-spin" : "")}
            aria-hidden="true"
          />
          Refresh
        </button>
      </div>

      {/* Playtomic-Style 7-Day Horizontal Quick Date Picker */}
      {quickDates.length > 0 ? (
        <div
          role="group"
          aria-label="Quick select play date"
          className="flex w-full max-w-full gap-1.5 overflow-x-auto pb-1"
        >
          {quickDates.map((d) => {
            const active = selectedDate === d.iso;
            return (
              <button
                key={d.iso}
                type="button"
                onClick={() => handleDateChange(d.iso)}
                className={cn(
                  "flex min-w-[54px] shrink-0 cursor-pointer flex-col items-center rounded-xl border px-2 py-2 text-center transition-all",
                  active
                    ? "border-lime bg-lime text-paper shadow-[0_6px_18px_rgba(216,255,75,0.22)]"
                    : "border-line bg-paper text-muted hover:border-accent/60 hover:text-ink",
                )}
              >
                <span className="text-[10px] font-bold uppercase tracking-wider">
                  {d.weekday}
                </span>
                <span className="mt-0.5 font-heading text-base leading-tight font-bold">
                  {d.dayNum}
                </span>
                <span className="text-[9px] font-semibold uppercase opacity-80">
                  {d.month}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label
          htmlFor="availability-date"
          className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.12em] text-muted"
        >
          <CalendarDays className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          Or pick any date
        </label>
        <input
          id="availability-date"
          type="date"
          min={initialDate}
          value={selectedDate}
          onChange={(e) => handleDateChange(e.target.value)}
          className="min-h-10 w-full rounded-xl border border-control/80 bg-paper px-3.5 text-sm font-semibold text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
        />
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {loading ? (
        <div className="grid grid-cols-2 gap-2 py-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-16 animate-pulse rounded-xl border border-line bg-paper"
            />
          ))}
        </div>
      ) : slots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-control bg-paper p-5 text-center text-xs text-muted">
          No open slots available for {selectedDate}. Try another date.
        </div>
      ) : (
        <div className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto pr-0.5">
          {slots.map((slot) => {
            const isSelected = slot.slotStartIso === selectedSlotIso;
            const priceText = formatBdtFromPaisa(
              parseNumericStringToPaisa(slot.priceBdt.toFixed(2)),
            );

            return (
              <button
                key={slot.slotStartIso}
                type="button"
                disabled={!slot.available}
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedSlotIso(slot.slotStartIso);
                  setError(null);
                  idempotencyKeyRef.current = generateIdempotencyKey();
                }}
                className={cn(
                  "flex flex-col items-start rounded-xl border p-3 text-left transition-all duration-150",
                  slot.available
                    ? isSelected
                      ? "border-lime bg-violet text-white shadow-[0_8px_22px_rgba(37,99,235,0.42)] ring-1 ring-lime/60 cursor-pointer"
                      : "border-line bg-paper text-ink hover:border-accent hover:bg-raised/70 cursor-pointer"
                    : "border-line/50 bg-paper/40 text-muted/50 line-through cursor-not-allowed opacity-60",
                )}
              >
                <span className="flex items-center gap-1 font-mono text-xs font-bold">
                  <Clock className="h-3 w-3 opacity-80" aria-hidden="true" />
                  {slot.startTime}–{slot.endTime}
                </span>
                <div className="mt-1.5 flex w-full items-center justify-between gap-1 text-[11px]">
                  <span
                    className={cn(
                      "font-heading font-bold",
                      isSelected
                        ? "text-lime"
                        : slot.available
                          ? "text-accent"
                          : "text-muted/60",
                    )}
                  >
                    {priceText}
                  </span>
                  <span
                    className={cn(
                      "rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                      isSelected
                        ? "bg-white/20 text-white"
                        : slot.available
                          ? "bg-accent/15 text-accent"
                          : "bg-raised text-muted",
                    )}
                  >
                    {slot.available
                      ? "Open"
                      : UNAVAILABLE_LABELS[slot.unavailableReason ?? "booked"]}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {selectedSlot ? (
        <div className="space-y-3 rounded-xl border border-lime/40 bg-lime/10 p-3.5 text-xs text-ink">
          <div className="space-y-1">
            <p className="flex items-center gap-1.5 font-extrabold text-lime">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {selectedDate} · {selectedSlot.startTime}–{selectedSlot.endTime}
            </p>
            <p className="text-ink/90">
              Locked price snapshot:{" "}
              <strong className="font-heading text-white">
                {formatBdtFromPaisa(
                  parseNumericStringToPaisa(selectedSlot.priceBdt.toFixed(2)),
                )}
              </strong>{" "}
              (pay owner directly after acceptance)
            </p>
          </div>

          {isAuthenticated && userRole === "customer" ? (
            <div className="space-y-1">
              <label
                htmlFor="booking-notes"
                className="block font-bold text-ink"
              >
                Notes for owner (optional)
              </label>
              <input
                id="booking-notes"
                type="text"
                maxLength={500}
                placeholder="e.g. 7v7 team, need match ball"
                value={customerNotes}
                onChange={(e) => setCustomerNotes(e.target.value)}
                className="min-h-9 w-full rounded-lg border border-control bg-paper px-3 text-xs text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {!bookingServiceReady ? (
        <Alert variant="error" title="Bookings Temporarily Unavailable">
          Server booking configuration is currently incomplete. New booking
          requests are disabled until the platform administrator restores
          service readiness.
        </Alert>
      ) : isAuthenticated ? (
        userRole === "customer" ? (
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={!selectedSlot || loading || submitting}
            onClick={() => void handleSubmitBooking()}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Reserving slot...
              </>
            ) : selectedSlot ? (
              <>
                Submit Booking Request
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            ) : (
              "Select an Open Slot to Book"
            )}
          </Button>
        ) : (
          <Alert variant="info">
            Signed in as <strong>{userRole}</strong>. Switch to a customer
            account to submit turf booking requests.
          </Alert>
        )
      ) : (
        <Link
          href={`/login?next=${encodeURIComponent(`/turfs/${slug}`)}`}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-lime px-5 text-sm font-extrabold text-paper shadow-[0_10px_28px_rgba(216,255,75,0.22)] transition-all hover:bg-[#e5ff78]"
        >
          Sign in to Request Booking
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
