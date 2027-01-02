"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

interface PortalNavItem {
  label: string;
  href: string;
  active?: boolean;
}

export function PortalNavScroller({
  portalTitle,
  navItems,
}: {
  portalTitle: string;
  navItems: readonly PortalNavItem[];
}) {
  const activeRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({
        inline: "center",
        block: "nearest",
        behavior: "instant",
      });
    }
  }, [navItems]);

  return (
    <div className="relative border-t border-line/70 bg-surface/90">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-5 bg-gradient-to-r from-surface to-transparent sm:hidden"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-surface to-transparent sm:hidden"
      />
      <nav
        aria-label={`${portalTitle} navigation`}
        className="mx-auto flex w-full max-w-[1320px] gap-1.5 overflow-x-auto px-4 py-2.5 pr-8 sm:px-8 lg:px-12"
      >
        {navItems.map((item) => (
          <Link
            key={item.label}
            ref={item.active ? activeRef : undefined}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            className={
              item.active
                ? "shrink-0 whitespace-nowrap rounded-full border border-lime bg-lime px-4 py-1.5 text-xs font-extrabold text-paper shadow-[0_4px_14px_rgba(216,255,75,0.2)] transition-all"
                : "shrink-0 whitespace-nowrap rounded-full border border-transparent px-3.5 py-1.5 text-xs font-bold text-muted transition-all hover:border-control/70 hover:bg-raised hover:text-ink"
            }
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
