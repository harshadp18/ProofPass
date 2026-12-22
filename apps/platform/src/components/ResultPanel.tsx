import { cn } from "@/lib/cn";
import { getOutcomeMeta } from "@/lib/result-view";
import type { VerificationResult } from "@/lib/types";
import { ChecksList } from "./ChecksList";
import { TxLink } from "./TxLink";
import { Pill } from "./ui";

export interface ResultView
  extends Pick<
    VerificationResult,
    | "outcome"
    | "assurance"
    | "verifierName"
    | "verifierDomain"
    | "purposeLabel"
    | "issuerName"
    | "disclosedClaims"
    | "checks"
    | "ageOver18"
    | "txHash"
  > {
  credentialTitle?: string;
  /** What the outcome means (SPEC §8.3). */
  message?: string;
  /** The credential comes from a test document (§9.17). */
  testEvidence?: boolean;
}

export interface ResultPanelProps {
  result: ResultView;
  className?: string;
}

const TINT_BY_TONE = {
  ok: "bg-ok/8 border-ok/25 text-ok",
  warn: "bg-warn/8 border-warn/25 text-warn",
  bad: "bg-bad/8 border-bad/25 text-bad",
  neutral: "bg-ink/6 border-ink/15 text-ink",
} as const;

/**
 * Calm, static solid-white verification outcome panel with Assurance row,
 * disclosed claims table, and 8-row ChecksList.
 */
export function ResultPanel({ result, className }: ResultPanelProps) {
  const meta = getOutcomeMeta(result.outcome);

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <div className="overflow-hidden rounded-[12px] border border-line/12 bg-card">
        <div className={cn("border-b px-6 py-6", TINT_BY_TONE[meta.tone])}>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] opacity-80">
            {result.purposeLabel}
          </p>
          <h2 className="mt-1 font-display text-[36px] font-extrabold leading-[40px] tracking-[-0.03em]">
            {meta.word}
          </h2>
          <p className="mt-1.5 text-[14px] leading-[20px] text-ink">
            {[result.issuerName, result.credentialTitle, result.message]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>

        <dl className="divide-y divide-line/10 px-6">
          {result.assurance && (
            <div className="grid grid-cols-1 gap-1 py-4 sm:grid-cols-[170px_1fr] sm:items-baseline">
              <dt className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                Assurance
              </dt>
              <dd className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-ink">
                {result.assurance}
                {result.testEvidence && (
                  <Pill tone="neutral" size="sm">
                    Test document
                  </Pill>
                )}
              </dd>
            </div>
          )}
          <div className="grid grid-cols-1 gap-1 py-4 sm:grid-cols-[170px_1fr] sm:items-baseline">
            <dt className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Verifier
            </dt>
            <dd className="text-[14px] text-ink">
              {result.verifierName}{" "}
              <span className="font-mono text-[12px] text-muted">
                ({result.verifierDomain})
              </span>
            </dd>
          </div>
          {result.ageOver18 !== undefined && (
            <div className="grid grid-cols-1 gap-1 py-4 sm:grid-cols-[170px_1fr] sm:items-center">
              <dt className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                Age 18+ result
              </dt>
              <dd className="flex items-center gap-2">
                <Pill tone={result.ageOver18 ? "ok" : "warn"} size="sm">
                  {result.ageOver18 ? "18 or older" : "Under 18"}
                </Pill>
                {!result.ageOver18 && (
                  <span className="text-[13px] text-muted">
                    Credential signature is valid; holder is under 18.
                  </span>
                )}
              </dd>
            </div>
          )}
          {result.txHash && (
            <div className="grid grid-cols-1 gap-1 py-4 sm:grid-cols-[170px_1fr] sm:items-baseline">
              <dt className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                Onchain anchor
              </dt>
              <dd>
                <TxLink txHash={result.txHash} />
              </dd>
            </div>
          )}
        </dl>

        {result.disclosedClaims.length > 0 && (
          <div className="border-t border-line/10 px-6 py-4">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Disclosed information
            </p>
            <dl className="mt-3 divide-y divide-line/10 rounded-[10px] border border-line/10 bg-bg/50">
              {result.disclosedClaims.map((claim) => (
                <div
                  key={claim.key}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                >
                  <dt className="flex items-center gap-2 text-[14px] text-ink">
                    <span>{claim.label}</span>
                    {claim.required && (
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.07em] text-muted">
                        Required
                      </span>
                    )}
                  </dt>
                  <dd className="font-mono text-[13px] font-semibold text-ink">
                    {claim.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>

      <ChecksList checks={result.checks} />
    </div>
  );
}
