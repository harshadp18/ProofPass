"use client";

import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { Pill } from "@/components/IssuerPrimitives";
import { IssuerShell } from "@/components/IssuerShell";
import { cn } from "@/lib/cn";
import type { IssuerCredentialState } from "@/lib/issuer-config";
import { getIssuerConfig, useIssuerStore } from "@/lib/issuer-store";

type FilterKey = "ALL" | "OFFERED" | "ISSUED" | "SUSPENDED" | "REVOKED";

function stateTone(state: IssuerCredentialState) {
  switch (state) {
    case "ISSUED":
      return "ok";
    case "OFFERED":
      return "accent";
    case "SUSPENDED":
      return "warn";
    case "REVOKED":
    case "LOCKED":
      return "bad";
    case "OFFER_EXPIRED":
      return "neutral";
  }
}

function IssuerDashboardInner() {
  const kind = useIssuerStore((s) => s.kind);
  const allRecords = useIssuerStore((s) => s.records);
  const config = getIssuerConfig(kind);
  const [filter, setFilter] = useState<FilterKey>("ALL");

  const kindRecords = useMemo(
    () => allRecords.filter((r) => r.kind === kind),
    [allRecords, kind],
  );

  const filtered = useMemo(
    () =>
      filter === "ALL"
        ? kindRecords
        : kindRecords.filter((r) => r.state === filter),
    [kindRecords, filter],
  );

  const counts = {
    ALL: kindRecords.length,
    OFFERED: kindRecords.filter((r) => r.state === "OFFERED").length,
    ISSUED: kindRecords.filter((r) => r.state === "ISSUED").length,
    SUSPENDED: kindRecords.filter((r) => r.state === "SUSPENDED").length,
    REVOKED: kindRecords.filter((r) => r.state === "REVOKED").length,
  };

  return (
    <IssuerShell>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              {config.kind} / Credentials
            </p>
            <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
              Credentials
            </h1>
          </div>
          <Link
            href="/issue"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[8px] bg-accent px-5 text-[14px] font-semibold text-white transition-all hover:brightness-95 active:scale-[0.98]"
          >
            + Issue new
          </Link>
        </div>

        {/* State filter pills matching ./pngs/F-issuer/page-3.png */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by state">
          {(["ALL", "OFFERED", "ISSUED", "SUSPENDED", "REVOKED"] as FilterKey[]).map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                aria-pressed={active}
                className={cn(
                  "inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition-colors",
                  active
                    ? "border-ink bg-ink text-white"
                    : "border-line/15 bg-card text-ink hover:border-line/35",
                )}
              >
                <span className="capitalize">{key.toLowerCase()}</span>
                <span className="font-mono text-[11px] opacity-75 num">
                  {String(counts[key]).padStart(2, "0")}
                </span>
              </button>
            );
          })}
        </div>

        {/* Solid white CredentialTable */}
        <div className="overflow-x-auto rounded-[12px] border border-line/12 bg-card">
          <table className="w-full min-w-[680px] border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-line/10 bg-bg/60 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                <th className="px-4 py-3">{config.memberSingular}</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Issued</th>
                <th className="px-4 py-3">Expires</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/10">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-bg/40 transition-colors">
                  <td className="px-4 py-3.5">
                    <Link
                      href={`/credentials/${encodeURIComponent(row.id)}`}
                      className="inline-flex min-h-0 flex-col hover:text-accent"
                    >
                      <span className="font-semibold text-ink">{row.holderName}</span>
                      <span className="font-mono text-[12px] text-muted">{row.refId}</span>
                    </Link>
                  </td>
                  <td className="px-4 py-3.5 text-ink">{row.typeLabel}</td>
                  <td className="px-4 py-3.5">
                    <Pill tone={stateTone(row.state)}>
                      {row.state.replaceAll("_", " ")}
                    </Pill>
                  </td>
                  <td className="px-4 py-3.5 text-ink">{row.channel}</td>
                  <td className="px-4 py-3.5 font-mono text-[12px] text-muted num whitespace-nowrap">
                    {row.issuedAt ?? "—"}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-[12px] text-muted num whitespace-nowrap">
                    {row.expiresAt ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-[13px] text-muted">
          Public paper verification sample:{" "}
          <Link href="/d/doc-dce-deg-2026" className="font-mono text-accent underline underline-offset-2">
            /d/doc-dce-deg-2026
          </Link>
        </p>
      </div>
    </IssuerShell>
  );
}

export default function IssuerDashboardPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <IssuerDashboardInner />
    </Suspense>
  );
}
