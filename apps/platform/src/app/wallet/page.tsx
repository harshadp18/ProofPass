"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CredentialCard } from "@/components/CredentialCard";
import { DocumentAssurance } from "@/components/DocumentAssurance";
import { ScannedCard } from "@/components/ScannedCard";
import { WalletShell } from "@/components/WalletShell";
import { SyncNotice } from "@/components/WalletSync";
import { Banner, EmptyState, LinkButton, Pill } from "@/components/ui";
import { WalletIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { isTier2Enabled } from "@/lib/features";
import { BRIDGE_ORIGIN } from "@/lib/wallet/documents";
import { useCredentials, useScans, useWalletStore } from "@/lib/wallet/store";
import { credentialView } from "@/lib/wallet/view";
import { isCredentialExpired } from "@/lib/types";

type FilterKey = "all" | "stored" | "expired";

export default function WalletHomePage() {
  const stored = useCredentials();
  const credentials = useMemo(() => stored.map(credentialView), [stored]);
  const scans = useScans();
  const removeScan = useWalletStore((s) => s.removeScan);
  const setOriginal = useWalletStore((s) => s.setOriginal);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");

  const storedCount = useMemo(
    () => credentials.filter((c) => !isCredentialExpired(c.expiresAt)).length,
    [credentials],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return credentials.filter((cred) => {
      const expired = isCredentialExpired(cred.expiresAt);
      if (filter === "stored" && expired) return false;
      if (filter === "expired" && !expired) return false;
      if (!q) return true;
      return (
        cred.title.toLowerCase().includes(q) ||
        cred.issuerName.toLowerCase().includes(q) ||
        cred.issuerOrigin.toLowerCase().includes(q)
      );
    });
  }, [credentials, query, filter]);

  return (
    <WalletShell maxWidth="4xl">
      <div className="flex flex-col gap-5">
        {/* Heading + Obsidian stored count + Paste request link pill */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[26px] font-bold leading-[32px] tracking-[-0.02em] text-ink md:text-[30px] md:leading-[34px]">
              My credentials
            </h1>
            <Pill tone="obsidian" size="sm" className="num">
              {String(storedCount).padStart(2, "0")} Stored
            </Pill>
          </div>

          <LinkButton
            href="/wallet/scan?mode=paste"
            variant="secondary"
            shape="pill"
          >
            Paste request link
          </LinkButton>
        </div>

        <SyncNotice />

        {/* Search + filter chips */}
        {credentials.length > 0 && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search credentials…"
              aria-label="Search credentials"
              className="min-h-[44px] w-full rounded-full border border-line/15 bg-card px-4 text-[14px] text-ink placeholder:text-muted/70 shadow-[0_2px_10px_rgb(26_26_26/0.04)] sm:max-w-xs"
            />

            <div className="flex items-center gap-2" role="group" aria-label="Filter credentials">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "stored", label: "Stored" },
                  { id: "expired", label: "Expired" },
                ] as const
              ).map((chip) => {
                const active = filter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setFilter(chip.id)}
                    aria-pressed={active}
                    className={cn(
                      "inline-flex min-h-[44px] cursor-pointer items-center rounded-full border px-4 text-[13px] font-semibold transition-colors",
                      active
                        ? "border-ink bg-ink text-white"
                        : "border-line/15 bg-card text-ink hover:border-line/35",
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick actions */}
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/wallet/scan" variant="primary" shape="pill">
            Scan a request
          </LinkButton>
          {BRIDGE_ORIGIN && (
            <LinkButton href="/wallet/document" variant="secondary" shape="pill">
              Add a document
            </LinkButton>
          )}
          {isTier2Enabled() && (
            <LinkButton href="/wallet/paper" variant="secondary" shape="pill">
              Claim printed certificate
            </LinkButton>
          )}
        </div>

        {/* Credential grid (1-col phone, 2-col md+) */}
        {credentials.length === 0 ? (
          <EmptyState
            icon={<WalletIcon size={22} />}
            title="No credentials yet"
            description="No credentials yet. Open the invite link from your college, employer or community."
            action={
              <LinkButton href="/wallet/scan" variant="secondary">
                Scan or paste a link
              </LinkButton>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((cred) => (
              <CredentialCard
                key={cred.id}
                credential={cred}
                note={
                  cred.source === "DOCUMENT_BRIDGE" && (
                    <DocumentAssurance
                      evidence={cred.evidence}
                      nameMatch={cred.nameMatch}
                      className="mt-2"
                    />
                  )
                }
                href={`/wallet/credentials/${encodeURIComponent(cred.id)}`}
              />
            ))}

            {/* Dashed add-a-credential tile matching ./pngs/C-wallet/page-06.png */}
            <Link
              href="/wallet/scan"
              className="flex min-h-[154px] flex-col justify-center rounded-[12px] border border-dashed border-ink/25 bg-card/75 p-5 transition-all duration-150 hover:border-accent hover:bg-card"
            >
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Add a credential
              </p>
              <p className="mt-1.5 text-[14px] leading-[20px] text-ink">
                Open the invite link from your college, employer or community. It lands here.
              </p>
            </Link>
          </div>
        )}

        {/* Cards from pictures: apart from the credentials, because they prove nothing (DV-75) */}
        {scans.length > 0 && (
          <section aria-label="Scanned images" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {scans.map((scan) => (
              <ScannedCard
                key={scan.id}
                scan={scan}
                onOriginal={(file) => {
                  setOriginal({ card: scan, file });
                  router.push("/wallet/document");
                }}
                onRemove={() => void removeScan(scan.id)}
              />
            ))}
          </section>
        )}

        {/* Browser storage reminder */}
        <Banner tone="warn" animate={false}>
          Your browser may clear wallet data if storage runs low.{" "}
          <Link href="/wallet/settings" className="font-semibold text-accent underline underline-offset-2">
            Settings
          </Link>
        </Banner>
      </div>
    </WalletShell>
  );
}
