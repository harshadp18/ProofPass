import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "obsidian" | "secondary" | "danger" | "ghost";
export type ButtonSize = "md" | "lg";
export type ButtonShape = "rounded" | "pill";

const BASE =
  "inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap select-none cursor-pointer " +
  "transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] " +
  "disabled:cursor-not-allowed disabled:active:scale-100";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-white border border-accent shadow-[0_1px_2px_rgb(26_26_26/0.08)] " +
    "hover:brightness-[0.94] disabled:bg-accent/45 disabled:border-accent/45 disabled:hover:brightness-100",
  obsidian:
    "bg-ink text-white border border-ink shadow-[0_1px_2px_rgb(26_26_26/0.08)] " +
    "hover:bg-ink/88 disabled:bg-ink/45 disabled:border-ink/45",
  secondary:
    "bg-card text-ink border border-line/18 " +
    "hover:border-line/40 hover:bg-bg/70 disabled:text-muted/60 disabled:border-line/12 disabled:hover:bg-card",
  danger:
    "bg-bad/8 text-bad border border-bad/28 " +
    "hover:bg-bad/14 hover:border-bad/45 disabled:text-bad/45 disabled:bg-bad/4 disabled:border-bad/15",
  ghost:
    "bg-transparent text-ink border border-transparent " +
    "hover:bg-ink/6 disabled:text-muted/55 disabled:hover:bg-transparent",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-[44px] px-4 text-[14px] leading-none",
  lg: "min-h-[48px] px-5 text-[15px] leading-none",
};

const SHAPE_CLASSES: Record<ButtonShape, string> = {
  rounded: "rounded-[8px]",
  pill: "rounded-full",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: ButtonShape;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  shape = "rounded",
  loading = false,
  fullWidth = false,
  icon,
  iconRight,
  disabled,
  type = "button",
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        BASE,
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        SHAPE_CLASSES[shape],
        fullWidth && "w-full",
        className,
      )}
      {...props}
    >
      {loading ? <Spinner size="sm" /> : icon}
      <span>{children}</span>
      {!loading && iconRight}
    </button>
  );
}

export interface LinkButtonProps extends Omit<ComponentProps<typeof Link>, "className"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: ButtonShape;
  fullWidth?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  className?: string;
}

export function LinkButton({
  variant = "primary",
  size = "md",
  shape = "rounded",
  fullWidth = false,
  icon,
  iconRight,
  className,
  children,
  ...props
}: LinkButtonProps) {
  return (
    <Link
      className={cn(
        BASE,
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        SHAPE_CLASSES[shape],
        fullWidth && "w-full",
        className,
      )}
      {...props}
    >
      {icon}
      <span>{children}</span>
      {iconRight}
    </Link>
  );
}
