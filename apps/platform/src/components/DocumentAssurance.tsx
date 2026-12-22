import type { Evidence } from "@proofpass/core";
import { cn } from "@/lib/cn";
import { DOCUMENT_ASSURANCE } from "@/lib/wallet/view";
import { Pill } from "./ui";

/** Fixed label of every checked document, and the mark of a test document (D-28, D-30). */
export function DocumentAssurance({
  evidence,
  className,
}: {
  evidence?: Evidence | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex flex-wrap items-center gap-2 text-[13px] leading-[19px] text-muted",
        className,
      )}
    >
      {DOCUMENT_ASSURANCE}
      {evidence === "TEST" && (
        <Pill tone="neutral" size="sm">
          Test document
        </Pill>
      )}
    </span>
  );
}
