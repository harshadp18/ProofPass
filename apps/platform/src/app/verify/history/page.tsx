"use client";

import { VerifierNav } from "@/components/VerifierNav";
import { Pill } from "@/components/ui";
import { LockIcon } from "@/components/ui/icons";
import { MOCK_RECEIPTS } from "@/lib/mocks";
import { getOutcomeMeta } from "@/lib/result-view";
import { formatDateTime } from "@/lib/types";

export default function VerifierHistoryPage() {
  return (
    <VerifierNav>
      <div className="flex flex-col gap-6">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            Verify / History
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
            Verification history
          </h1>
        </div>

        {/* Mobile (< md): Stacked cards — zero horizontal scrolling */}
        <ul className="flex flex-col gap-3 md:hidden" aria-label="Verification history">
          {MOCK_RECEIPTS.map((row) => {
            const meta = getOutcomeMeta(row.outcome);
            return (
              <li
                key={row.id}
                className="flex flex-col gap-3 rounded-[12px] border border-line/12 bg-card p-4 shadow-[0_1px_2px_rgb(26_26_26/0.03)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-display text-[16px] font-semibold leading-[21px] text-ink">
                      {row.purposeLabel}
                    </p>
                    <p className="mt-0.5 font-mono text-[12px] text-muted">
                      {row.credentialTitle ?? "—"}
                    </p>
                  </div>
                  <Pill tone={meta.tone} size="sm">
                    {meta.word}
                  </Pill>
                </div>

                <div className="rounded-[8px] border border-line/10 bg-bg/60 px-3 py-2">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Disclosed claims
                  </p>
                  <p className="mt-0.5 text-[13.5px] text-ink">
                    {row.sharedClaims.length > 0
                      ? row.sharedClaims.join(", ")
                      : "Nothing shared"}
                  </p>
                </div>

                <p className="border-t border-line/10 pt-2.5 font-mono text-[11.5px] text-muted num">
                  {formatDateTime(row.timestamp)}
                </p>
              </li>
            );
          })}
        </ul>

        {/* Desktop/Tablet (md+): Existing table unchanged */}
        <div className="hidden overflow-x-auto rounded-[12px] border border-line/12 bg-card md:block">
          <table className="w-full min-w-[600px] border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-line/10 bg-bg/60 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                <th className="px-4 py-3">Purpose</th>
                <th className="px-4 py-3">Disclosed claims</th>
                <th className="px-4 py-3">Outcome</th>
                <th className="px-4 py-3">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/10">
              {MOCK_RECEIPTS.map((row) => {
                const meta = getOutcomeMeta(row.outcome);
                return (
                  <tr key={row.id}>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-ink">{row.purposeLabel}</p>
                      <p className="font-mono text-[12px] text-muted">
                        {row.credentialTitle ?? "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-ink">
                      {row.sharedClaims.length > 0
                        ? row.sharedClaims.join(", ")
                        : "Nothing shared"}
                    </td>
                    <td className="px-4 py-3.5">
                      <Pill tone={meta.tone} size="sm">
                        {meta.word}
                      </Pill>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[12px] text-muted num whitespace-nowrap">
                      {formatDateTime(row.timestamp)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="flex items-start gap-2 text-[13px] text-muted">
          <LockIcon size={15} className="mt-0.5 text-ink/70" />
          <span>
            Verifiers never receive raw documents or unrequested fields. Only outcomes and explicitly approved claims appear here.
          </span>
        </p>
      </div>
    </VerifierNav>
  );
}
