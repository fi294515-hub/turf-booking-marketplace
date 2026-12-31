import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export interface AlertProps {
  variant?: "error" | "success" | "info" | "warning";
  title?: string;
  children: ReactNode;
  className?: string;
}

const styles = {
  error: "border-rose-400/35 bg-rose-500/12 text-rose-100",
  success: "border-lime/35 bg-lime/10 text-[#f3ffbd]",
  info: "border-accent/35 bg-violet-tint/85 text-ink",
  warning: "border-amber-400/35 bg-amber-400/12 text-amber-100",
};

const iconStyles = {
  error: "text-rose-300",
  success: "text-lime",
  info: "text-accent",
  warning: "text-amber-300",
};

export function Alert({
  variant = "info",
  title,
  children,
  className,
}: AlertProps) {
  const Icon =
    variant === "success"
      ? CheckCircle2
      : variant === "info"
        ? Info
        : AlertCircle;

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-xl border p-3.5 text-sm",
        styles[variant],
        className,
      )}
    >
      <Icon
        className={cn("mt-0.5 h-4 w-4 shrink-0", iconStyles[variant])}
        aria-hidden="true"
      />
      <div className="space-y-0.5">
        {title ? <p className="font-bold">{title}</p> : null}
        <div className="leading-5 text-current/90">{children}</div>
      </div>
    </div>
  );
}
