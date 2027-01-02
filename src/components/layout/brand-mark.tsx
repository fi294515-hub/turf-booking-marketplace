import Link from "next/link";

import { cn } from "@/lib/utils/cn";

interface BrandMarkProps {
  href?: string;
  size?: "sm" | "md";
  className?: string;
}

export function BrandMark({
  href = "/",
  size = "md",
  className,
}: BrandMarkProps) {
  const isSmall = size === "sm";

  return (
    <Link
      href={href}
      aria-label="TurfBD Marketplace home"
      className={cn(
        "group inline-flex min-h-11 items-center gap-2.5 rounded-sm transition-opacity hover:opacity-95",
        className,
      )}
    >
      <span
        className={cn(
          "relative grid shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-[#071024] via-[#1d4ed8] to-[#0284c7] text-lime shadow-[0_6px_20px_rgba(37,99,235,0.4)] ring-1 ring-inset ring-accent/45 transition-transform duration-200 group-hover:scale-105",
          isSmall ? "size-7 sm:size-8" : "size-8 sm:size-10",
        )}
      >
        <svg
          aria-hidden="true"
          width={isSmall ? 18 : 22}
          height={isSmall ? 18 : 22}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Architectural Football Pitch Crest */}
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <line x1="12" y1="5" x2="12" y2="19" />
          <circle cx="12" cy="12" r="2.6" />
          <path d="M3 9.5h2.5v5H3" />
          <path d="M21 9.5h-2.5v5H21" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-display font-black italic tracking-[-0.015em] text-ink",
            isSmall ? "text-[20px] sm:text-[23px]" : "text-[22px] sm:text-[30px]",
          )}
        >
          turf<span className="text-accent">BD</span>
          <span
            className={cn(
              "ml-0.5 text-lime",
              isSmall ? "text-xs" : "text-sm sm:text-base",
            )}
          >
            .live
          </span>
        </span>
        {!isSmall ? (
          <span className="hidden text-[9px] font-bold tracking-[0.2em] text-muted uppercase sm:block">
            Verified Arena Network
          </span>
        ) : null}
      </span>
    </Link>
  );
}
