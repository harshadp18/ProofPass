"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { useRef } from "react";
import { cn } from "@/lib/cn";

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  badge?: number;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: SegmentedControlProps<T>) {
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  function moveFocus(nextIndex: number) {
    const opt = options[nextIndex];
    if (!opt || opt.disabled) return;
    onChange(opt.value);
    buttonsRef.current[nextIndex]?.focus();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    const count = options.length;
    if (count === 0) return;

    if (e.key === "ArrowRight") {
      e.preventDefault();
      let next = (idx + 1) % count;
      while (options[next]?.disabled && next !== idx) next = (next + 1) % count;
      moveFocus(next);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      let next = (idx - 1 + count) % count;
      while (options[next]?.disabled && next !== idx) next = (next - 1 + count) % count;
      moveFocus(next);
    } else if (e.key === "Home") {
      e.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) moveFocus(first);
    } else if (e.key === "End") {
      e.preventDefault();
      for (let i = count - 1; i >= 0; i -= 1) {
        if (!options[i]?.disabled) {
          moveFocus(i);
          break;
        }
      }
    }
  }

  const widthPct = options.length > 0 ? 100 / options.length : 100;

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "relative grid rounded-[10px] border border-line/12 bg-bg p-1",
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))` }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-[7px] bg-card shadow-[0_1px_3px_rgb(26_26_26/0.09)] transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          width: `calc(${widthPct}% - ${8 / Math.max(1, options.length)}px)`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />
      {options.map((opt, idx) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonsRef.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              "relative z-10 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[7px] px-3 text-[14px] font-medium whitespace-nowrap cursor-pointer",
              "transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
              selected ? "text-ink" : "text-muted hover:text-ink",
              opt.disabled && "cursor-not-allowed opacity-50",
            )}
          >
            <span>{opt.label}</span>
            {typeof opt.badge === "number" && opt.badge > 0 && (
              <span
                className={cn(
                  "inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none num",
                  selected ? "bg-accent text-white" : "bg-ink/10 text-ink",
                )}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
