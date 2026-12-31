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
        "group inline-flex min-h-11 items-center gap-2 rounded-sm transition-opacity hover:opacity-95",
        className,
      )}
    >
      <span
        className={cn(
          "grid shrink-0 -skew-x-8 place-items-center rounded-md bg-black text-[#65abff] ring-1 ring-inset ring-[#4275b7] transition-transform group-hover:scale-105",
          isSmall ? "size-7" : "size-8 sm:size-9",
        )}
      >
        <svg
          aria-hidden="true"
          width={isSmall ? 16 : 20}
          height={isSmall ? 16 : 20}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="skew-x-8"
        >
          <path
            d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"
            fill="currentColor"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span
        className={cn(
          "font-display leading-none font-black italic tracking-[-0.015em] text-ink",
          isSmall ? "text-[23px]" : "text-[25px] sm:text-[30px]",
        )}
      >
        turf<span className="text-[#82baff]">BD</span>
        <span
          className={cn(
            "ml-0.5 text-lime",
            isSmall ? "text-xs" : "text-sm sm:text-base",
          )}
        >
          .live
        </span>
      </span>
    </Link>
  );
}
