import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type PillTone = "ok" | "warn" | "bad" | "accent" | "neutral" | "obsidian";

export interface PillProps {
  tone?: PillTone;
  dot?: boolean;
  size?: "sm" | "md";
  children: ReactNode;
  className?: string;
}

/**
 * Tinted status/metadata pill matching A-design-system (10% fill, 25% border, 100% text).
 * Status tones (ok, warn, bad) MUST only sit on solid surfaces — never on glass/backdrop.
 */
const TONE_CLASSES: Record<PillTone, string> = {
  ok: "bg-ok/10 border-ok/25 text-ok",
  warn: "bg-warn/10 border-warn/25 text-warn",
  bad: "bg-bad/10 border-bad/25 text-bad",
  accent: "bg-accent/10 border-accent/25 text-accent",
  neutral: "bg-ink/6 border-ink/15 text-muted",
  obsidian: "bg-ink border-ink text-white",
};

const SIZE_CLASSES: Record<NonNullable<PillProps["size"]>, string> = {
  sm: "px-2 py-0.5 text-[10px] leading-[14px]",
  md: "px-2.5 py-1 text-[11px] leading-[16px]",
};

export function Pill({
  tone = "neutral",
  dot = false,
  size = "md",
  children,
  className,
}: PillProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-mono font-semibold uppercase tracking-[0.06em] whitespace-nowrap",
        TONE_CLASSES[tone],
        SIZE_CLASSES[size],
        className,
      )}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={cn(
            "h-1.5 w-1.5 rounded-full bg-current",
            tone === "accent" && "pulse-dot",
          )}
        />
      )}
      {children}
    </span>
  );
}
