import { cn } from "@/lib/cn";
import {
  reasonText,
  signatureText,
  signedDocumentText,
  VERDICT_VIEW,
  type CheckedDocument,
} from "@/lib/wallet/documents";
import { VCT } from "@proofpass/core/vct";
import { Pill } from "./ui";

const TINT = {
  ok: "bg-ok/8 border-ok/25 text-ok",
  warn: "bg-warn/8 border-warn/25 text-warn",
  bad: "bg-bad/8 border-bad/25 text-bad",
} as const;

/** Verdict of a document check (SPEC §9.26 item 4), in the style of the verifier's ResultPanel. */
export function VerdictCard({ checked }: { checked: CheckedDocument }) {
  const { result } = checked;
  const signed =
    checked.minted && checked.credential.vct === VCT.SIGNED_DOCUMENT
      ? checked.credential.claims
      : null;
  const { text } = VERDICT_VIEW[result.verdict];
  // A genuine signature of somebody that we do not know is no reason for a green card.
  const tone = signed?.issuerRecognised === false ? "warn" : VERDICT_VIEW[result.verdict].tone;
  return (
    <div
      role={tone === "ok" ? "status" : "alert"}
      className="overflow-hidden rounded-[12px] border border-line/12 bg-card"
    >
      <div className={cn("border-b px-5 py-5", TINT[tone])}>
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] opacity-80">
          Document check
        </p>
        <h2 className="mt-1 font-display text-[28px] font-bold leading-[32px] tracking-[-0.02em]">
          {text}
        </h2>
        <p className="mt-1.5 text-[14px] leading-[20px] text-ink [overflow-wrap:anywhere]">
          {signed
            ? signedDocumentText(signed, checked.minted ? checked.result.incomplete : [])
            : reasonText(result, checked.sent)}
        </p>
        {result.reason !== "OK" && (
          <p className="mt-1.5 font-mono text-[11px] text-muted">{result.reason}</p>
        )}
      </div>
      {result.signerLabel && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            Signed by
          </p>
          <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-ink">
            {result.signerLabel}
            {result.evidence === "TEST" && (
              <Pill tone="neutral" size="sm">
                Test document
              </Pill>
            )}
          </p>
          {checked.minted && result.signature && (
            <p className="w-full text-[13px] leading-[19px] text-muted">
              {signatureText(result.signature)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
