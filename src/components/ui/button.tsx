import type { ButtonHTMLAttributes } from "react";

import { cn } from "@/lib/utils/cn";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "lime";
  size?: "sm" | "md" | "lg";
}

const variantClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary:
    "bg-violet text-white hover:bg-violet-hover border border-accent/25 shadow-[0_8px_24px_rgba(16,185,129,0.28)] hover:shadow-[0_10px_28px_rgba(16,185,129,0.38)]",
  secondary:
    "bg-raised text-ink hover:bg-line/80 border border-control/80 hover:border-accent/70",
  danger:
    "bg-rose-600 text-white hover:bg-rose-500 border border-rose-400/25 shadow-[0_6px_18px_rgba(225,29,72,0.25)]",
  ghost:
    "bg-transparent text-muted hover:bg-raised hover:text-ink border border-transparent",
  lime:
    "bg-lime text-paper hover:bg-[#e5ff78] border border-transparent font-extrabold shadow-[0_8px_24px_rgba(216,255,75,0.22)]",
};

const sizeClasses: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "min-h-9 px-3.5 text-xs",
  md: "min-h-10 px-4 text-sm",
  lg: "min-h-11 px-5 text-sm",
};

export function Button({
  className,
  variant = "primary",
  size = "md",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl font-bold transition-all duration-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  );
}
