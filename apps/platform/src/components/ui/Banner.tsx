import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AlertTriangleIcon, CheckCircleIcon, InfoIcon } from "./icons";

export type BannerTone = "info" | "ok" | "warn" | "bad";

export interface BannerProps {
  tone?: BannerTone;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
  role?: "status" | "alert";
  animate?: boolean;
}

const OUTER_CLASSES: Record<BannerTone, string> = {
  info: "border-accent/25",
  ok: "border-ok/25",
  warn: "border-warn/25",
  bad: "border-bad/25",
};

const TINT_CLASSES: Record<BannerTone, string> = {
  info: "bg-accent/8",
  ok: "bg-ok/8",
  warn: "bg-warn/8",
  bad: "bg-bad/8",
};

const ICON_CLASSES: Record<BannerTone, string> = {
  info: "text-accent",
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
};

/**
 * Always backed by opaque solid bg-card underneath the 8% status tint so status
 * colours never sit directly on glass or the decorative backdrop.
 */
export function Banner({
  tone = "info",
  title,
  children,
  action,
  className,
  role,
  animate = true,
}: BannerProps) {
  const Icon =
    tone === "ok"
      ? CheckCircleIcon
      : tone === "info"
        ? InfoIcon
        : AlertTriangleIcon;

  return (
    <div
      role={role ?? (tone === "bad" || tone === "warn" ? "alert" : "status")}
      className={cn(
        "overflow-hidden rounded-[8px] border bg-card",
        OUTER_CLASSES[tone],
        animate && "enter-soft",
        className,
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-start gap-3 px-4 py-3 text-[14px] leading-[20px] text-ink",
          TINT_CLASSES[tone],
        )}
      >
        <Icon size={18} className={cn("mt-0.5", ICON_CLASSES[tone])} />
        <div className="min-w-0 flex-1">
          {title && <p className="font-semibold text-ink">{title}</p>}
          <div className={cn(title && "mt-0.5 text-ink/90")}>{children}</div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}
