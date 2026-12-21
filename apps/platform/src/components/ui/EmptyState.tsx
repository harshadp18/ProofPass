import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[12px] border border-dashed border-line/20 bg-card px-6 py-10 text-center",
        className,
      )}
    >
      {icon && (
        <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full border border-line/12 bg-bg text-muted">
          {icon}
        </div>
      )}
      <h3 className="font-display text-[17px] font-semibold leading-[24px] text-ink">
        {title}
      </h3>
      <p className="mt-1 max-w-sm text-[14px] leading-[20px] text-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
