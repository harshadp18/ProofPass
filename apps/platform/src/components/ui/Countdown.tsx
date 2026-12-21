"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { ClockIcon } from "./icons";

export interface CountdownProps {
  expiresAt: string | number;
  label?: string;
  onExpire?: () => void;
  className?: string;
}

function getRemainingSeconds(target: number): number {
  return Math.max(0, Math.ceil((target - Date.now()) / 1000));
}

function formatTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function Countdown({
  expiresAt,
  label = "Request expires in",
  onExpire,
  className,
}: CountdownProps) {
  const targetMs = typeof expiresAt === "number" ? expiresAt : Date.parse(expiresAt);
  // Defer wall-clock calculation until after hydration to prevent SSR/client mismatch
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const initial = getRemainingSeconds(targetMs);
    setRemaining(initial);
    if (initial <= 0) {
      onExpire?.();
      return;
    }

    const timer = window.setInterval(() => {
      const next = getRemainingSeconds(targetMs);
      setRemaining(next);
      if (next <= 0) {
        window.clearInterval(timer);
        onExpire?.();
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [targetMs, onExpire]);

  const urgent = remaining !== null && remaining > 0 && remaining < 60;
  const expired = remaining !== null && remaining <= 0;

  return (
    <div
      role="timer"
      aria-live="off"
      className={cn("flex items-center justify-between gap-3", className)}
    >
      <span className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] text-muted whitespace-nowrap">
        <ClockIcon size={15} />
        <span>{expired ? "Expired" : label}</span>
      </span>
      <span
        className={cn(
          "font-mono text-[20px] font-semibold leading-none tracking-[-0.02em] num",
          expired ? "text-muted" : urgent ? "text-warn" : "text-ink",
        )}
      >
        {remaining === null ? "--:--" : formatTime(remaining)}
      </span>
    </div>
  );
}
