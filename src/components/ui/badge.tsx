import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export interface BadgeProps {
  variant?: "neutral" | "success" | "warning" | "danger" | "info" | "lime";
  children: ReactNode;
  className?: string;
}

const styles = {
  neutral: "border-line bg-raised/90 text-muted",
  success: "border-accent/35 bg-accent/12 text-accent",
  warning: "border-amber-400/35 bg-amber-400/12 text-amber-200",
  danger: "border-rose-400/35 bg-rose-500/15 text-rose-200",
  info: "border-accent/35 bg-violet-tint text-accent",
  lime: "border-lime bg-lime text-paper font-extrabold",
};

export function Badge({
  variant = "neutral",
  children,
  className,
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide",
        styles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
