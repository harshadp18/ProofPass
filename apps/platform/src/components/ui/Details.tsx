import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ChevronDownIcon } from "./icons";

export interface DetailsProps {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}

export function Details({ summary, children, defaultOpen = false, className }: DetailsProps) {
  return (
    <details
      open={defaultOpen}
      className={cn(
        "group rounded-[10px] border border-line/12 bg-card px-4",
        className,
      )}
    >
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 py-2 text-[14px] font-medium text-ink [&::-webkit-details-marker]:hidden">
        <span>{summary}</span>
        <ChevronDownIcon
          size={16}
          className="text-muted transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-open:rotate-180"
        />
      </summary>
      <div className="border-t border-line/10 py-3 text-[13px] leading-[20px] text-muted">
        {children}
      </div>
    </details>
  );
}
