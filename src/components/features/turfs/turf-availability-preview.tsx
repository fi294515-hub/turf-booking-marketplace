"use client";

import { CalendarDays, CheckCircle2, Clock, Loader2, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";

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
}

const UNAVAILABLE_LABELS: Record<
  NonNullable<TimeSlotAvailability["unavailableReason"]>,
  string
> = {
  booked: "Reserved",
  blocked: "Blocked",
  past: "Passed",
};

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

  const fetchSlots = useCallback(
    async (date: string) => {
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
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Live Slot Availability
          </h2>
          <p className="text-xs text-slate-500">
            {slotDurationMinutes}-minute slots · Verified on server (Asia/Dhaka)
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchSlots(selectedDate)}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", loading ? "animate-spin" : "")}
            aria-hidden="true"
          />
          Refresh
        </button>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="availability-date"
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
        >
          <CalendarDays className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          Select booking date
        </label>
        <input
          id="availability-date"
          type="date"
          min={initialDate}
          value={selectedDate}
          onChange={(e) => handleDateChange(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-200"
        />
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {loading ? (
        <div className="grid grid-cols-2 gap-2 py-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-14 animate-pulse rounded-lg bg-slate-100"
            />
          ))}
        </div>
      ) : slots.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-600">
          No open slots available for {selectedDate}. Try selecting another date.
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
                onClick={() => {
                  setSelectedSlotIso(slot.slotStartIso);
                  setError(null);
                  idempotencyKeyRef.current = generateIdempotencyKey();
                }}
                className={cn(
                  "flex flex-col items-start rounded-lg border p-2.5 text-left transition-colors",
                  slot.available
                    ? isSelected
                      ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-200 cursor-pointer"
                      : "border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/40 cursor-pointer"
                    : "border-slate-200 bg-slate-100/80 text-slate-400 cursor-not-allowed",
                )}
              >
                <span className="flex items-center gap-1 text-xs font-semibold text-slate-900">
                  <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
                  {slot.startTime}–{slot.endTime}
                </span>
                <div className="mt-1 flex w-full items-center justify-between gap-1 text-[11px]">
                  <span className="font-semibold text-emerald-800">
                    {priceText}
                  </span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 font-medium",
                      slot.available
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600",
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
        <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
          <div className="space-y-1">
            <p className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              Selected: {selectedDate} · {selectedSlot.startTime}–{selectedSlot.endTime}
            </p>
            <p>
              Locked price snapshot:{" "}
              <strong>
                {formatBdtFromPaisa(
                  parseNumericStringToPaisa(selectedSlot.priceBdt.toFixed(2)),
                )}
              </strong>{" "}
              (Pay owner directly after acceptance)
            </p>
          </div>

          {isAuthenticated && userRole === "customer" ? (
            <div className="space-y-1">
              <label
                htmlFor="booking-notes"
                className="block font-medium text-emerald-900"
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
                className="w-full rounded-md border border-emerald-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {isAuthenticated ? (
        userRole === "customer" ? (
          <Button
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
              "Submit Booking Request"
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
          className="flex h-11 w-full items-center justify-center rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
        >
          Sign in to Request Booking
        </Link>
      )}
    </div>
  );
}
