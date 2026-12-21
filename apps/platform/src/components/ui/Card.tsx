import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type CardSurface = "solid" | "paper" | "glass";
export type CardPadding = "none" | "sm" | "md" | "lg" | "xl";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  surface?: CardSurface;
  padded?: CardPadding;
  interactive?: boolean;
}

const SURFACE_CLASSES: Record<CardSurface, string> = {
  solid: "bg-card border border-line/12 rounded-[12px] shadow-[0_1px_2px_rgb(26_26_26/0.03)]",
  paper: "bg-bg border border-line/12 rounded-[12px]",
  glass: "glass rounded-[16px]",
};

const PAD_CLASSES: Record<CardPadding, string> = {
  none: "",
  sm: "p-3",
  md: "p-4",
  lg: "p-5",
  xl: "p-6",
};

export function Card({
  surface = "solid",
  padded = "lg",
  interactive = false,
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        SURFACE_CLASSES[surface],
        PAD_CLASSES[padded],
        interactive &&
          "transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-[0_14px_36px_rgb(26_26_26/0.10)]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
