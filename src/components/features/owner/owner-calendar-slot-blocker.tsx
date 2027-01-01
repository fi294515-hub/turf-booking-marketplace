"use client";

import {
  Ban,
  CalendarClock,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import {
  formatBdtFromPaisa,
  parseNumericStringToPaisa,
} from "@/lib/utils/currency";
import type { OwnerCalendarBlock } from "@/services/owner-dashboard.service";

interface CalendarTurfOption {
  id: string;
  slug: string;
  name: string;
  area: string;
}

interface SlotItem {
  startTime: string;
  endTime: string;
  slotStartIso: string;
  slotEndIso: string;
  priceBdt: number;
  available: boolean;
  unavailableReason: "booked" | "blocked" | "past" | null;
}

interface OwnerCalendarSlotBlockerProps {
  turfs: CalendarTurfOption[];
  initialTurfId?: string;
  initialDate: string;
  blockedPeriods: OwnerCalendarBlock[];
}

export function OwnerCalendarSlotBlocker({
  turfs,
  initialTurfId,
  initialDate,
  blockedPeriods,
}: OwnerCalendarSlotBlockerProps) {
  const router = useRouter();
  const [selectedTurfId, setSelectedTurfId] = useState(
    initialTurfId && turfs.some((t) => t.id === initialTurfId)
      ? initialTurfId
      : (turfs[0]?.id ?? ""),
  );
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [blockType, setBlockType] = useState<
    "manual" | "private_event" | "maintenance" | "holiday"
  >("manual");
  const [reason, setReason] = useState("Walk-in / Offline booking");
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [busySlotIso, setBusySlotIso] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const activeTurf =
    turfs.find((t) => t.id === selectedTurfId) ?? turfs[0] ?? null;

  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate);
  const currentKey =
    activeTurf && isValidDate
      ? `${activeTurf.slug}|${selectedDate}|${refreshNonce}`
      : null;
  const loadingSlots = Boolean(currentKey && loadedKey !== currentKey);

  const triggerReload = useCallback(() => {
    setRefreshNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!activeTurf || !isValidDate || !currentKey) return;
    const controller = new AbortController();
    let cancelled = false;

    fetch(
      `/api/turfs/${encodeURIComponent(activeTurf.slug)}/availability?date=${encodeURIComponent(selectedDate)}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then((res) => res.json().then((payload) => ({ ok: res.ok, payload })))
      .then(({ ok, payload }) => {
        if (cancelled) return;
        setSlots(ok ? (payload?.data?.slots ?? []) : []);
        setLoadedKey(currentKey);
      })
      .catch(() => {
        if (cancelled) return;
        setSlots([]);
        setLoadedKey(currentKey);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeTurf, isValidDate, selectedDate, currentKey]);

  function findMatchingBlock(slot: SlotItem): OwnerCalendarBlock | undefined {
    if (!activeTurf) return undefined;
    const slotStartMs = new Date(slot.slotStartIso).getTime();
    const slotEndMs = new Date(slot.slotEndIso).getTime();
    return blockedPeriods.find((bp) => {
      if (bp.turfId !== activeTurf.id) return false;
      const bpStartMs = new Date(bp.startsAt).getTime();
      const bpEndMs = new Date(bp.endsAt).getTime();
      return bpStartMs < slotEndMs && bpEndMs > slotStartMs;
    });
  }

  async function handleBlockSlot(slot: SlotItem) {
    if (!activeTurf) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      setFeedback({
        type: "error",
        text: "Enter a short reason (at least 3 characters) before blocking a slot.",
      });
      return;
    }

    setBusySlotIso(slot.slotStartIso);
    setFeedback(null);
    try {
      const res = await fetch("/api/owner/turfs/blocked-periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turfId: activeTurf.id,
          startsAt: slot.slotStartIso,
          endsAt: slot.slotEndIso,
          blockType,
          reason: cleanReason,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to block slot.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Blocked ${slot.startTime}–${slot.endTime} on ${selectedDate} (${cleanReason}). Customers can no longer book this slot.`,
      });
      triggerReload();
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while blocking slot.",
      });
    } finally {
      setBusySlotIso(null);
    }
  }

  async function handleUnblockSlot(slot: SlotItem, block: OwnerCalendarBlock) {
    if (!activeTurf) return;
    setBusySlotIso(slot.slotStartIso);
    setFeedback(null);
    try {
      const res = await fetch("/api/owner/turfs/blocked-periods", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turfId: activeTurf.id,
          periodId: block.id,
        }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        setFeedback({
          type: "error",
          text: payload?.error?.message ?? "Failed to reopen blocked slot.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Reopened ${slot.startTime}–${slot.endTime} on ${selectedDate}. Customers can book this slot again.`,
      });
      triggerReload();
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while reopening blocked slot.",
      });
    } finally {
      setBusySlotIso(null);
    }
  }

  if (turfs.length === 0) return null;

  return (
    <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <CalendarClock
              className="h-4 w-4 text-lime"
              aria-hidden="true"
            />
            Quick 1-Click Offline Slot Blocker
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Tap any open slot below to mark a walk-in / phone booking as
            unavailable immediately. Tap a blocked slot to reopen it. Confirmed
            online bookings cannot be overwritten.
          </p>
        </div>
        {activeTurf ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={loadingSlots}
            onClick={triggerReload}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", loadingSlots ? "animate-spin" : "")}
              aria-hidden="true"
            />
            Refresh Slots
          </Button>
        ) : null}
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <label
            htmlFor="quick-block-turf"
            className="text-xs font-semibold text-muted"
          >
            Turf
          </label>
          <select
            id="quick-block-turf"
            value={selectedTurfId}
            onChange={(e) => setSelectedTurfId(e.target.value)}
            className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-xs text-ink"
          >
            {turfs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="quick-block-date"
            className="text-xs font-semibold text-muted"
          >
            Date (Asia/Dhaka)
          </label>
          <input
            id="quick-block-date"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-xs text-ink"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="quick-block-type"
            className="text-xs font-semibold text-muted"
          >
            Block type
          </label>
          <select
            id="quick-block-type"
            value={blockType}
            onChange={(e) =>
              setBlockType(
                e.target.value as
                  | "manual"
                  | "private_event"
                  | "maintenance"
                  | "holiday",
              )
            }
            className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-xs text-ink"
          >
            <option value="manual">Walk-in / Manual Block</option>
            <option value="private_event">Private Event / Tournament</option>
            <option value="maintenance">Maintenance</option>
            <option value="holiday">Holiday</option>
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="quick-block-reason"
            className="text-xs font-semibold text-muted"
          >
            Reason label
          </label>
          <input
            id="quick-block-reason"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Walk-in booking"
            className="w-full rounded-lg border border-control bg-paper px-3 py-2 text-xs text-ink placeholder:text-control"
          />
        </div>
      </div>

      {loadingSlots ? (
        <div className="flex items-center gap-2 rounded-xl border border-line bg-paper p-6 text-xs text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading live slots for {selectedDate}...
        </div>
      ) : slots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-control bg-paper p-5 text-xs text-muted">
          No open operating slots found for this date (or the turf is still
          pending admin approval). You can also manage custom multi-hour blocks
          in <strong>My Turfs → Blocked Periods</strong>.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {slots.map((slot) => {
            const isBusy = busySlotIso === slot.slotStartIso;
            const matchingBlock =
              slot.unavailableReason === "blocked"
                ? findMatchingBlock(slot)
                : undefined;
            const isPast = slot.unavailableReason === "past";
            const isOnlineBooked = slot.unavailableReason === "booked";
            const isBlocked = slot.unavailableReason === "blocked";

            const priceText = formatBdtFromPaisa(
              parseNumericStringToPaisa(slot.priceBdt.toFixed(2)),
            );

            return (
              <button
                key={slot.slotStartIso}
                type="button"
                disabled={
                  isBusy ||
                  isPast ||
                  isOnlineBooked ||
                  (isBlocked && !matchingBlock)
                }
                onClick={() => {
                  if (slot.available) {
                    void handleBlockSlot(slot);
                  } else if (isBlocked && matchingBlock) {
                    void handleUnblockSlot(slot, matchingBlock);
                  }
                }}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-xl border p-3 text-left text-xs transition-colors",
                  slot.available
                    ? "border-line bg-paper hover:border-amber-400 hover:bg-amber-950/20 cursor-pointer"
                    : isBlocked && matchingBlock
                      ? "border-amber-400/60 bg-amber-950/25 hover:border-lime cursor-pointer"
                      : isOnlineBooked
                        ? "border-accent/40 bg-violet-tint/30 opacity-85 cursor-not-allowed"
                        : "border-line/60 bg-paper/40 opacity-50 cursor-not-allowed",
                )}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="font-mono font-bold text-ink">
                    {slot.startTime}–{slot.endTime}
                  </span>
                  {isBusy ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin text-accent"
                      aria-hidden="true"
                    />
                  ) : slot.available ? (
                    <CheckCircle2
                      className="h-3.5 w-3.5 text-lime"
                      aria-hidden="true"
                    />
                  ) : isBlocked ? (
                    <Ban
                      className="h-3.5 w-3.5 text-amber-300"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>

                <span className="text-[11px] font-semibold text-muted">
                  {priceText}
                </span>

                <span
                  className={cn(
                    "mt-0.5 text-[10px] font-bold uppercase tracking-wide",
                    slot.available
                      ? "text-lime"
                      : isBlocked
                        ? "text-amber-300"
                        : isOnlineBooked
                          ? "text-accent"
                          : "text-control",
                  )}
                >
                  {slot.available
                    ? "Open · Tap to Block"
                    : isBlocked
                      ? matchingBlock
                        ? "Blocked · Tap to Open"
                        : "Blocked"
                      : isOnlineBooked
                        ? "Online Reserved"
                        : "Passed"}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function OwnerCalendarUnblockButton({
  turfId,
  periodId,
}: {
  turfId: string;
  periodId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleRemove() {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/owner/turfs/blocked-periods", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turfId, periodId }),
      });
      if (!res.ok) {
        setFailed(true);
        return;
      }
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      disabled={busy}
      onClick={() => void handleRemove()}
      title={failed ? "Failed to reopen — click to retry" : "Reopen slot"}
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Trash2 className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
      )}
      {failed ? "Retry" : "Reopen"}
    </Button>
  );
}
