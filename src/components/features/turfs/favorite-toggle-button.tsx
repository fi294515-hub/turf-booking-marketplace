"use client";

import { Heart, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { cn } from "@/lib/utils/cn";

interface FavoriteToggleButtonProps {
  turfId: string;
  initialSaved: boolean;
  isAuthenticatedCustomer: boolean;
  className?: string;
  showLabel?: boolean;
}

export function FavoriteToggleButton({
  turfId,
  initialSaved,
  isAuthenticatedCustomer,
  className,
  showLabel = false,
}: FavoriteToggleButtonProps) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);

  async function handleToggle() {
    if (!isAuthenticatedCustomer) {
      router.push("/login?next=/turfs");
      return;
    }

    setBusy(true);
    const nextSaved = !saved;
    setSaved(nextSaved);

    try {
      const response = await fetch("/api/favorites", {
        method: nextSaved ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turfId }),
      });

      if (!response.ok) {
        setSaved(!nextSaved);
        if (response.status === 401) {
          router.push("/login");
        }
        return;
      }

      router.refresh();
    } catch {
      setSaved(!nextSaved);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={busy}
      aria-pressed={saved}
      aria-label={saved ? "Remove from favorite turfs" : "Save to favorite turfs"}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-60",
        saved
          ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
          : "border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50",
        showLabel ? "px-3 py-2" : "h-9 w-9",
        className,
      )}
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <Heart
          className={cn("h-4 w-4", saved ? "fill-rose-600 text-rose-600" : "")}
          aria-hidden="true"
        />
      )}
      {showLabel ? <span>{saved ? "Saved" : "Save"}</span> : null}
    </button>
  );
}
