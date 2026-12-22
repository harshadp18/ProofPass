"use client";

import { CredentialsResponse, type CredentialState } from "@proofpass/core/api/issuer";
import { VCT_DISPLAY_NAMES } from "@proofpass/core/vct";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Pill } from "@/components/IssuerPrimitives";
import { IssuerShell } from "@/components/IssuerShell";
import { ErrorNotice, PortalState } from "@/components/PortalState";
import { apiFetch } from "@/lib/api-client";
import { attestationPage, attestationRow, type CredentialRow } from "@/lib/attestations";
import { cn } from "@/lib/cn";
import { isTier2Enabled } from "@/lib/features";
import { CHANNEL_LABELS, formatDate, formatDateTime, stateLabel } from "@/lib/issuer-config";
import { useIssuer } from "@/lib/issuer-context";

type FilterKey = "ALL" | "OFFERED" | "ISSUED" | "SUSPENDED" | "REVOKED";

function stateTone(state: CredentialState) {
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

export default function IssuerDashboardPage() {
  return (
    <IssuerShell>
      <Dashboard />
    </IssuerShell>
  );
}

function Dashboard() {
  const { kind, config } = useIssuer();
  const isBridge = kind === "BRIDGE";
  const [filter, setFilter] = useState<FilterKey>("ALL");
  const list = useInfiniteQuery({
    queryKey: ["credentials", "list"],
    queryFn: async ({
      pageParam,
    }): Promise<{ items: CredentialRow[]; nextCursor: string | null }> => {
      if (isBridge) {
        const { items, nextCursor } = await attestationPage(pageParam);
        return { items: items.map(attestationRow), nextCursor };
      }
      return apiFetch(
        `/api/v1/credentials${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ""}`,
        { schema: CredentialsResponse },
      );
    },
    initialPageParam: "",
    getNextPageParam: (page) => page.nextCursor,
    staleTime: 0,
    // Never show an old list first: its top row could be another credential.
    gcTime: 0,
  });
  if (!list.data) return <PortalState error={list.error} />;

  const records = list.data.pages.flatMap((page) => page.items);
  const filtered = filter === "ALL" ? records : records.filter((r) => r.state === filter);
  const count = (state: CredentialState) => records.filter((r) => r.state === state).length;
  const counts = {
    ALL: records.length,
    OFFERED: count("OFFERED"),
    ISSUED: count("ISSUED"),
    SUSPENDED: count("SUSPENDED"),
    REVOKED: count("REVOKED"),
  };

  const filters = (["ALL", "OFFERED", "ISSUED", "SUSPENDED", "REVOKED"] as FilterKey[]).filter(
    (key) => !isBridge || key !== "OFFERED",
  );

  return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              {kind} / Credentials
            </p>
            <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
              Credentials
            </h1>
          </div>
          {!isBridge && (
            <Link
              href="/issue"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[8px] bg-accent px-5 text-[14px] font-semibold text-white transition-all hover:brightness-95 active:scale-[0.98]"
            >
              + Issue new
            </Link>
          )}
        </div>

        {/* State filter pills matching ./pngs/F-issuer/page-3.png */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by state">
          {filters.map((key) => {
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
                  {list.hasNextPage && "+"}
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
                <th className="px-4 py-3">{isBridge ? "Id" : config.memberSingular}</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">State</th>
                {!isBridge && <th className="px-4 py-3">Channel</th>}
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
                      <span className="font-semibold text-ink">{row.member.displayName}</span>
                      <span className="font-mono text-[12px] text-muted">{row.member.memberRef}</span>
                    </Link>
                  </td>
                  <td className="px-4 py-3.5 text-ink">{VCT_DISPLAY_NAMES[row.vct]}</td>
                  <td className="px-4 py-3.5">
                    <Pill tone={stateTone(row.state)}>
                      {stateLabel(row.state)}
                    </Pill>
                  </td>
                  {row.channel && (
                    <td className="px-4 py-3.5 text-ink">{CHANNEL_LABELS[row.channel]}</td>
                  )}
                  <td className="px-4 py-3.5 font-mono text-[12px] text-muted num whitespace-nowrap">
                    {row.issuedAt ? formatDateTime(row.issuedAt) : "—"}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-[12px] text-muted num whitespace-nowrap">
                    {row.expiresAt ? formatDate(row.expiresAt) : "—"}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={isBridge ? 5 : 6} className="px-4 py-8 text-center text-muted">
                    No credentials here yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {list.error && <ErrorNotice error={list.error} />}
        {list.hasNextPage && (
          <button
            type="button"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
            className="min-h-[44px] w-fit cursor-pointer self-center rounded-[8px] border border-line/18 bg-card px-4 text-[13.5px] font-semibold text-ink hover:border-line/40"
          >
            {list.isFetchingNextPage ? "Loading…" : "Load more"}
          </button>
        )}

        {isTier2Enabled() && (
          <p className="text-[13px] text-muted">
            Public paper verification sample:{" "}
            <Link href="/d/doc-dce-deg-2026" className="font-mono text-accent underline underline-offset-2">
              /d/doc-dce-deg-2026
            </Link>
          </p>
        )}
      </div>
  );
}
