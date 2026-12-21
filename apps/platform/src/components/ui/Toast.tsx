"use client";

import { useEffect } from "react";
import { cn } from "@/lib/cn";
import { CheckCircleIcon, InfoIcon, AlertTriangleIcon } from "./icons";

export interface ToastProps {
  message: string | null;
  tone?: "ok" | "info" | "warn";
  onDismiss: () => void;
  durationMs?: number;
  className?: string;
}

export function Toast({
  message,
  tone = "ok",
  onDismiss,
  durationMs = 4000,
  className,
}: ToastProps) {
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [message, durationMs, onDismiss]);

  if (!message) return null;

  const Icon =
    tone === "ok"
      ? CheckCircleIcon
      : tone === "info"
        ? InfoIcon
        : AlertTriangleIcon;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "fixed bottom-24 left-1/2 z-50 -translate-x-1/2 md:bottom-6 md:left-auto md:right-6 md:translate-x-0",
        "pointer-events-none",
        className,
      )}
    >
      <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-[14px] font-medium text-white shadow-[0_12px_32px_rgb(26_26_26/0.24)] enter-soft">
        <Icon size={16} className="text-white" />
        <span>{message}</span>
      </div>
    </div>
  );
}
