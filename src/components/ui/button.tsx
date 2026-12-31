import type { ButtonHTMLAttributes } from "react";

import { cn } from "@/lib/utils/cn";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "lime";
  size?: "sm" | "md" | "lg";
}

const variantClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary:
    "bg-violet text-white hover:bg-violet-hover border border-transparent shadow-[0_6px_18px_rgba(96,41,237,0.28)]",
  secondary:
    "bg-raised text-ink hover:bg-line/70 border border-control/80 hover:border-accent/70",
  danger:
    "bg-rose-600 text-white hover:bg-rose-500 border border-transparent",
  ghost:
    "bg-transparent text-muted hover:bg-raised hover:text-ink border border-transparent",
  lime:
    "bg-lime text-paper hover:bg-[#ecff87] border border-transparent font-extrabold",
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
        "inline-flex items-center justify-center gap-2 rounded-lg font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  );
}
