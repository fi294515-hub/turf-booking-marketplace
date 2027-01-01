"use client";

import { Heart, Loader2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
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
  const pathname = usePathname();
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);

  async function handleToggle() {
    if (!isAuthenticatedCustomer) {
      const nextTarget =
        pathname && pathname.startsWith("/") ? pathname : "/turfs";
      router.push(`/login?next=${encodeURIComponent(nextTarget)}`);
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
        "inline-flex items-center justify-center gap-1.5 border text-xs font-bold transition-colors cursor-pointer disabled:opacity-60",
        showLabel
          ? cn(
              "min-h-11 rounded-lg px-3.5",
              saved
                ? "border-accent bg-violet-tint text-accent hover:bg-violet-tint-hover"
                : "border-control bg-surface text-ink hover:border-accent hover:text-accent",
            )
          : cn(
              "grid size-11 place-items-center rounded-full border-control bg-paper/90 backdrop-blur-xs hover:bg-raised",
              saved ? "text-accent" : "text-ink",
            ),
        className,
      )}
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <Heart
          className={cn(
            "h-[18px] w-[18px]",
            saved ? "fill-current text-accent" : "",
          )}
          aria-hidden="true"
        />
      )}
      {showLabel ? <span>{saved ? "Saved" : "Save"}</span> : null}
    </button>
  );
}
