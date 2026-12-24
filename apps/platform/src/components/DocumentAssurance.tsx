import type { Evidence } from "@proofpass/core";
import { cn } from "@/lib/cn";
import type { VaultCredential } from "@/lib/wallet/vault";
import { DOCUMENT_ASSURANCE } from "@/lib/wallet/view";
import { Pill } from "./ui";

/** Fixed label of every checked document, and the mark of a test document (D-28, D-30). */
export function DocumentAssurance({
  evidence,
  nameMatch,
  className,
}: {
  evidence?: Evidence | null;
  /** Compared on this device when the document was added (DV-78). */
  nameMatch?: VaultCredential["nameMatch"];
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
      {nameMatch === "NOT_MATCHED" && (
        <Pill tone="warn" size="sm">
          Name not matched
        </Pill>
      )}
    </span>
  );
}
