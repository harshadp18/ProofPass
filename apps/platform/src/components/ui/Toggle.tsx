"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";

export interface ToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

export function Toggle({
  label,
  description,
  checked,
  onChange,
  required = false,
  disabled = false,
  className,
}: ToggleProps) {
  const id = useId();
  const isLocked = disabled || required;

  return (
    <div className={cn("flex items-center justify-between gap-4 py-2", className)}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor={id}
            className={cn(
              "text-[15px] leading-[22px] font-medium text-ink",
              !isLocked && "cursor-pointer",
            )}
          >
            {label}
          </label>
          {required && (
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              Required
            </span>
          )}
        </div>
        {description && (
          <p className="mt-0.5 text-[13px] leading-[18px] text-muted">{description}</p>
        )}
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={isLocked}
        onClick={() => {
          if (!isLocked) onChange(!checked);
        }}
        className={cn(
          "relative inline-flex h-[44px] w-[52px] shrink-0 items-center justify-center rounded-full",
          isLocked ? "cursor-not-allowed" : "cursor-pointer",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "relative flex h-[28px] w-[48px] items-center rounded-full p-[3px]",
            "transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
            checked
              ? required
                ? "bg-accent/55"
                : "bg-accent"
              : "bg-ink/25",
          )}
        >
          <span
            className={cn(
              "h-[22px] w-[22px] rounded-full bg-card shadow-[0_1px_3px_rgb(26_26_26/0.2)]",
              "transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
              checked ? "translate-x-[20px]" : "translate-x-0",
            )}
          />
        </span>
      </button>
    </div>
  );
}
