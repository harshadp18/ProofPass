import { cn } from "@/lib/cn";
import { countPassedChecks } from "@/lib/result-view";
import type { CheckRow } from "@/lib/types";
import { Pill } from "./ui";

export interface ChecksListProps {
  checks: CheckRow[];
  className?: string;
}

/**
 * 8-row verification checklist matching ./pngs/A-design-system (14 - CHECKS).
 * Always sits on solid white bg-card. Calm and static.
 */
export function ChecksList({ checks, className }: ChecksListProps) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[12px] border border-line/12 bg-card",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 border-b border-line/10 bg-bg/60 px-4 py-3">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
          Checks
        </p>
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink num">
          {countPassedChecks(checks)}
        </p>
      </div>

      <ol className="divide-y divide-line/10">
        {checks.map((row) => (
          <li key={row.index} className="px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-baseline gap-3">
                <span className="font-mono text-[11px] font-medium text-muted num">
                  {row.index}
                </span>
                <span className="text-[14px] font-medium leading-[20px] text-ink">
                  {row.label}
                </span>
              </div>
              <Pill
                size="sm"
                tone={
                  row.status === "PASSED"
                    ? "ok"
                    : row.status === "FAILED"
                      ? "bad"
                      : "neutral"
                }
              >
                {row.status === "PASSED"
                  ? "Passed"
                  : row.status === "FAILED"
                    ? "Failed"
                    : "Not reached"}
              </Pill>
            </div>
            {row.detail && (
              <p className="mt-1 pl-7 text-[13px] leading-[18px] text-bad">
                {row.detail}
              </p>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
