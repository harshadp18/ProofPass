"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertIcon, CheckIcon, Pill } from "@/components/IssuerPrimitives";
import { IssuerShell } from "@/components/IssuerShell";
import { cn } from "@/lib/cn";
import { getPlatformUrl } from "@/lib/issuer-config";
import { getIssuerConfig, useIssuerStore } from "@/lib/issuer-store";

type DeliveryMode = "DIRECT" | "DIGITAL" | "PAPER";

type IssuedResult =
  | { mode: "DIRECT"; recipientName: string; claimed: boolean }
  | { mode: "NOT_LINKED"; recipientName: string }
  | { mode: "DIGITAL"; recipientName: string; link: string; expiresLabel: string }
  | { mode: "PAPER"; recipientName: string; docId: string; claimCode: string };

function IssueCredentialInner() {
  const searchParams = useSearchParams();
  const mockScenario = searchParams.get("mock");

  const kind = useIssuerStore((s) => s.kind);
  const addRecord = useIssuerStore((s) => s.addRecord);
  const config = getIssuerConfig(kind);

  const [query, setQuery] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState(config.members[0]?.id ?? "");
  const [selectedType, setSelectedType] = useState(config.credentialTypes[0]?.type ?? "");
  const [delivery, setDelivery] = useState<DeliveryMode>("DIRECT");
  const [result, setResult] = useState<IssuedResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSelectedMemberId(config.members[0]?.id ?? "");
    setSelectedType(config.credentialTypes[0]?.type ?? "");
    setResult(null);
  }, [kind, config]);

  const members = config.members.filter((m) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return m.displayName.toLowerCase().includes(q) || m.refId.toLowerCase().includes(q);
  });

  const member =
    config.members.find((m) => m.id === selectedMemberId) ?? config.members[0]!;
  const credType =
    config.credentialTypes.find((t) => t.type === selectedType) ??
    config.credentialTypes[0]!;

  function buildInviteLink(): string {
    const platform = getPlatformUrl();
    const id = `off-${Math.random().toString(36).slice(2, 8)}`;
    return `${platform}/wallet/offer?iss=${encodeURIComponent(config.origin)}#o=${id}&c=${Math.random().toString(36).slice(2, 8)}`;
  }

  function handleIssue() {
    setCopied(false);
    const expiryDate = new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));

    if (delivery === "DIRECT") {
      if (!member.walletLinked || mockScenario === "WALLET_NOT_LINKED") {
        setResult({ mode: "NOT_LINKED", recipientName: member.displayName });
        return;
      }
      addRecord({
        id: `${member.refId}-${Date.now().toString(36)}`,
        kind,
        holderName: member.displayName,
        refId: member.refId,
        detailMeta: member.meta,
        typeLabel: credType.label,
        state: "OFFERED",
        channel: "Direct",
        issuedAt: null,
        expiresAt: null,
        statusIndex: Math.floor(1200 + Math.random() * 600),
        offerStatus: "Waiting to be claimed",
      });
      setResult({ mode: "DIRECT", recipientName: member.displayName, claimed: false });
      return;
    }

    if (delivery === "DIGITAL") {
      const link = buildInviteLink();
      addRecord({
        id: `${member.refId}-${Date.now().toString(36)}`,
        kind,
        holderName: member.displayName,
        refId: member.refId,
        detailMeta: member.meta,
        typeLabel: credType.label,
        state: "OFFERED",
        channel: "Digital",
        issuedAt: null,
        expiresAt: expiryDate,
        statusIndex: Math.floor(1200 + Math.random() * 600),
        offerStatus: "7-day invite link created",
      });
      setResult({
        mode: "DIGITAL",
        recipientName: member.displayName,
        link,
        expiresLabel: expiryDate,
      });
      return;
    }

    // PAPER certificate channel
    const docId = `doc-${kind.slice(0, 3).toLowerCase()}-${Date.now().toString(36).slice(-5)}`;
    const claimCode = "K7M2-9P4Q";
    addRecord({
      id: docId,
      kind,
      holderName: member.displayName,
      refId: member.refId,
      detailMeta: member.meta,
      typeLabel: credType.label,
      state: "ISSUED",
      channel: "Paper",
      issuedAt: "Just now",
      expiresAt: "15 Jun 2031",
      statusIndex: Math.floor(1200 + Math.random() * 600),
      offerStatus: "Paper certificate generated",
    });
    setResult({
      mode: "PAPER",
      recipientName: member.displayName,
      docId,
      claimCode,
    });
  }

  function switchFallbackInvite() {
    const expiryDate = new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    setResult({
      mode: "DIGITAL",
      recipientName: member.displayName,
      link: buildInviteLink(),
      expiresLabel: expiryDate,
    });
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function downloadMockCertificate(docId: string, claimCode: string) {
    const content = [
      `PROOFPASS PRINTABLE CERTIFICATE`,
      `Issuer: ${config.displayName} (${config.origin})`,
      `Recipient: ${member.displayName} (${member.refId})`,
      `Credential: ${credType.label}`,
      `Document ID: ${docId}`,
      `Verification URL: http://localhost:3001/d/${docId}`,
      `One-time claim code: ${claimCode}`,
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${docId}-certificate.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <IssuerShell>
      <div className="flex flex-col gap-6">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            {config.kind} / Issue
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
            Issue a credential
          </h1>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
          {/* Left 3-step issuance form */}
          <div className="flex flex-col gap-7 rounded-[12px] border border-line/12 bg-card p-6">
            {/* Step 01 Member picker */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-ok font-mono text-[11px] font-semibold text-white">
                  01
                </span>
                <h2 className="font-display text-[17px] font-semibold text-ink">
                  {config.memberSingular}
                </h2>
              </div>

              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Find ${config.memberSingular.toLowerCase()} by name or ${config.idLabel.toLowerCase()}…`}
                className="min-h-[44px] w-full rounded-[8px] border border-line/20 bg-card px-3.5 text-[14.5px] text-ink"
              />

              <div className="flex flex-col gap-2">
                {members.map((m) => {
                  const active = m.id === selectedMemberId;
                  return (
                    <label
                      key={m.id}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 rounded-[10px] border p-3.5 transition-colors",
                        active ? "border-accent bg-accent/5" : "border-line/14 bg-card hover:border-line/35",
                      )}
                    >
                      <input
                        type="radio"
                        name="member"
                        checked={active}
                        onChange={() => setSelectedMemberId(m.id)}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-ink">{m.displayName}</span>
                          <div className="flex items-center gap-1.5">
                            {m.walletLinked && <Pill tone="ok">Wallet linked</Pill>}
                            {!m.active && <Pill tone="warn">{config.inactiveLabel}</Pill>}
                          </div>
                        </div>
                        <p className="font-mono text-[12px] text-muted">{m.refId}</p>
                        <p className="text-[13px] text-muted">{m.meta}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* Step 02 Credential type */}
            <section className="flex flex-col gap-3 border-t border-line/10 pt-6">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-ok font-mono text-[11px] font-semibold text-white">
                  02
                </span>
                <h2 className="font-display text-[17px] font-semibold text-ink">
                  Credential type
                </h2>
              </div>

              <div className="flex flex-col gap-2">
                {config.credentialTypes.map((ct) => {
                  const active = ct.type === selectedType;
                  return (
                    <label
                      key={ct.type}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 rounded-[10px] border p-3.5 transition-colors",
                        active ? "border-accent bg-accent/5" : "border-line/14 bg-card hover:border-line/35",
                      )}
                    >
                      <input
                        type="radio"
                        name="cred-type"
                        checked={active}
                        onChange={() => setSelectedType(ct.type)}
                        className="mt-0.5"
                      />
                      <div>
                        <p className="font-semibold text-ink">{ct.label}</p>
                        <p className="text-[13px] text-muted">{ct.description}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* Step 03 Delivery */}
            <section className="flex flex-col gap-3 border-t border-line/10 pt-6">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-ok font-mono text-[11px] font-semibold text-white">
                  03
                </span>
                <h2 className="font-display text-[17px] font-semibold text-ink">
                  Delivery
                </h2>
              </div>

              <div className="flex flex-col gap-2">
                {(
                  [
                    { id: "DIRECT", label: "Send to wallet", desc: "Drops directly into a linked holder's Inbox (30-day expiry, no QR)." },
                    { id: "DIGITAL", label: "Invite link", desc: "One-time 7-day invite link for first issuance (no QR, no countdown)." },
                    { id: "PAPER", label: "Printable certificate", desc: "Certificate PDF with QR and one-time claim code for paper check." },
                  ] as const
                ).map((opt) => {
                  const active = delivery === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 rounded-[10px] border p-3.5 transition-colors",
                        active ? "border-accent bg-accent/5" : "border-line/14 bg-card hover:border-line/35",
                      )}
                    >
                      <input
                        type="radio"
                        name="delivery"
                        checked={active}
                        onChange={() => setDelivery(opt.id)}
                        className="mt-0.5"
                      />
                      <div>
                        <p className="font-semibold text-ink">{opt.label}</p>
                        <p className="text-[13px] text-muted">{opt.desc}</p>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleIssue}
                  className="inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-[8px] bg-accent px-6 text-[15px] font-semibold text-white transition-all hover:brightness-95 active:scale-[0.98]"
                >
                  {delivery === "DIRECT"
                    ? "Issue & send"
                    : delivery === "DIGITAL"
                      ? "Create invite link"
                      : "Generate certificate"}
                </button>
              </div>
            </section>
          </div>

          {/* Right confirmation panel — STRICTLY NO QR AND NO COUNTDOWN FOR DIRECT/DIGITAL */}
          <aside className="rounded-[12px] border border-line/12 bg-card p-6 lg:sticky lg:top-24">
            {!result ? (
              <div className="flex flex-col gap-2 text-[14px] text-muted">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em]">
                  Confirmation
                </p>
                <p className="text-ink font-semibold">Ready to issue</p>
                <p>
                  Choose a {config.memberSingular.toLowerCase()}, credential type, and delivery channel to see confirmation here.
                </p>
              </div>
            ) : result.mode === "DIRECT" ? (
              <div className="flex flex-col gap-4 enter-soft">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-ok/30 bg-ok/10 text-ok">
                  <CheckIcon size={22} />
                </span>
                <div>
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Direct issuance
                  </p>
                  <h3 className="mt-1 font-display text-[20px] font-semibold leading-[26px] text-ink">
                    Credential offer sent directly to {result.recipientName}
                  </h3>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-[10px] border border-line/10 bg-bg px-3.5 py-3">
                  <Pill tone={result.claimed ? "ok" : "accent"} dot={!result.claimed}>
                    {result.claimed ? "Added to wallet" : "Waiting to be claimed"}
                  </Pill>
                </div>
                {!result.claimed && (
                  <button
                    type="button"
                    onClick={() => setResult({ ...result, claimed: true })}
                    className="min-h-[44px] w-full cursor-pointer rounded-[8px] border border-line/18 bg-card px-4 text-[13.5px] font-semibold text-ink hover:border-line/40"
                  >
                    Simulate holder claim
                  </button>
                )}
              </div>
            ) : result.mode === "NOT_LINKED" ? (
              <div className="flex flex-col gap-4 enter-soft">
                <div className="flex items-start gap-2.5 rounded-[8px] border border-accent/25 bg-accent/8 p-3.5 text-[13.5px] text-ink">
                  <AlertIcon size={17} className="mt-0.5 text-accent" />
                  <span>
                    {result.recipientName} hasn&apos;t linked a ProofPass wallet yet. Create a 7-day invite link instead.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={switchFallbackInvite}
                  className="min-h-[44px] w-full cursor-pointer rounded-[8px] bg-accent px-4 text-[14px] font-semibold text-white hover:brightness-95"
                >
                  Create invite link
                </button>
              </div>
            ) : result.mode === "DIGITAL" ? (
              <div className="flex flex-col gap-4 enter-soft">
                <div>
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Invite link ready
                  </p>
                  <h3 className="mt-1 font-display text-[20px] font-semibold text-ink">
                    For {result.recipientName}
                  </h3>
                </div>
                <p className="text-[13.5px] text-muted">
                  Send this one-time link to the holder. Valid until{" "}
                  <span className="font-mono font-semibold text-ink num">
                    {result.expiresLabel}
                  </span>{" "}
                  (7 days).
                </p>
                <input
                  readOnly
                  value={result.link}
                  aria-label="Invite link"
                  className="min-h-[44px] w-full rounded-[8px] border border-line/15 bg-bg px-3 font-mono text-[12px] text-ink"
                />
                <button
                  type="button"
                  onClick={() => void copyLink(result.link)}
                  className="min-h-[44px] w-full cursor-pointer rounded-[8px] bg-ink px-4 text-[14px] font-semibold text-white hover:bg-ink/88"
                >
                  {copied ? "Invite link copied" : "Copy invite link"}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-4 enter-soft">
                <div>
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Printable certificate
                  </p>
                  <h3 className="mt-1 font-display text-[20px] font-semibold text-ink">
                    For {result.recipientName}
                  </h3>
                </div>
                <div className="rounded-[10px] border border-warn/25 bg-warn/10 p-3.5 text-[13px] text-warn">
                  <div className="flex items-start gap-2">
                    <AlertIcon size={16} className="mt-0.5" />
                    <span>
                      One-time claim code shown once. Print it strictly on the physical certificate copy.
                    </span>
                  </div>
                </div>
                <div className="rounded-[10px] border border-line/15 bg-bg p-4 text-center">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Claim code
                  </p>
                  <p className="mt-1 font-mono text-[26px] font-semibold tracking-[0.14em] text-ink num">
                    {result.claimCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => downloadMockCertificate(result.docId, result.claimCode)}
                  className="min-h-[44px] w-full cursor-pointer rounded-[8px] bg-accent px-4 text-[14px] font-semibold text-white hover:brightness-95"
                >
                  Download certificate PDF
                </button>
                <Link
                  href={`/d/${encodeURIComponent(result.docId)}`}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[8px] border border-line/18 bg-card px-4 text-[13.5px] font-semibold text-ink hover:border-line/40"
                >
                  Open public check page →
                </Link>
              </div>
            )}
          </aside>
        </div>
      </div>
    </IssuerShell>
  );
}

export default function IssueCredentialPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <IssueCredentialInner />
    </Suspense>
  );
}
