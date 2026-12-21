"use client";

import { useId } from "react";
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { AlertTriangleIcon, ChevronDownIcon } from "./icons";

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helper?: string;
  error?: string;
  rightSlot?: ReactNode;
  containerClassName?: string;
}

export function Field({
  label,
  helper,
  error,
  rightSlot,
  id: providedId,
  className,
  containerClassName,
  ...props
}: FieldProps) {
  const autoId = useId();
  const id = providedId ?? autoId;
  const descId = `${id}-desc`;

  return (
    <div className={cn("flex flex-col gap-1.5", containerClassName)}>
      <label htmlFor={id} className="text-[13px] font-medium leading-[18px] text-ink">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error || helper ? descId : undefined}
          className={cn(
            "w-full min-h-[44px] rounded-[8px] bg-card px-3.5 text-[15px] text-ink placeholder:text-muted/65",
            "border transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
            error
              ? "border-bad focus-visible:outline-bad"
              : "border-line/20 hover:border-line/40 focus-visible:border-accent",
            "disabled:bg-bg disabled:text-muted disabled:cursor-not-allowed",
            className,
          )}
          {...props}
        />
        {rightSlot}
      </div>
      {error ? (
        <p
          id={descId}
          role="alert"
          className="flex items-center gap-1.5 text-[13px] leading-[18px] text-bad enter-soft"
        >
          <AlertTriangleIcon size={14} />
          <span>{error}</span>
        </p>
      ) : helper ? (
        <p id={descId} className="text-[13px] leading-[18px] text-muted">
          {helper}
        </p>
      ) : null}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: SelectOption[];
  helper?: string;
  error?: string;
  containerClassName?: string;
}

export function SelectField({
  label,
  options,
  helper,
  error,
  id: providedId,
  className,
  containerClassName,
  ...props
}: SelectFieldProps) {
  const autoId = useId();
  const id = providedId ?? autoId;
  const descId = `${id}-desc`;

  return (
    <div className={cn("flex flex-col gap-1.5", containerClassName)}>
      <label htmlFor={id} className="text-[13px] font-medium leading-[18px] text-ink">
        {label}
      </label>
      <div className="relative h-[44px]">
        <select
          id={id}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error || helper ? descId : undefined}
          style={{
            WebkitAppearance: "none",
            MozAppearance: "none",
            appearance: "none",
          }}
          className={cn(
            "pp-select block h-[44px] w-full rounded-[8px] bg-card pl-3.5 pr-10 text-[15px] leading-[42px] text-ink",
            "border transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
            error
              ? "border-bad focus-visible:outline-bad"
              : "border-line/20 hover:border-line/40 focus-visible:border-accent",
            "disabled:bg-bg disabled:text-muted disabled:cursor-not-allowed",
            className,
          )}
          {...props}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon
          size={16}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
        />
      </div>
      {error ? (
        <p
          id={descId}
          role="alert"
          className="flex items-center gap-1.5 text-[13px] leading-[18px] text-bad enter-soft"
        >
          <AlertTriangleIcon size={14} />
          <span>{error}</span>
        </p>
      ) : helper ? (
        <p id={descId} className="text-[13px] leading-[18px] text-muted">
          {helper}
        </p>
      ) : null}
    </div>
  );
}
