"use client";

import {
  CreateOfferResponse,
  CredentialDetailResponse,
  MembersResponse,
  type CreateOfferRequest,
} from "@proofpass/core/api/issuer";
import { VCT, type VctId } from "@proofpass/core/vct";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notFound } from "next/navigation";
import { useEffect, useState } from "react";
import { Pill } from "@/components/IssuerPrimitives";
import { IssuerShell } from "@/components/IssuerShell";
import { ErrorNotice, PortalState } from "@/components/PortalState";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { isTier2Enabled } from "@/lib/features";
import { formatDate, memberMeta } from "@/lib/issuer-config";
import { useIssuer } from "@/lib/issuer-context";

type DeliveryMode = "DIRECT" | "DIGITAL" | "PAPER";
const CLAIM_POLL_MS = 3_000;

export default function IssueCredentialPage() {
  if (useIssuer().kind === "BRIDGE") notFound();
  return (
    <IssuerShell>
      <IssueCredential />
    </IssuerShell>
  );
}

function IssueCredential() {
  const { kind, config } = useIssuer();
  const client = useQueryClient();
  // The semester result needs a semester picker, which is tier 2 (V-16).
  const credentialTypes = config.credentialTypes.filter(
    (t) => isTier2Enabled() || t.type !== VCT.SEMESTER_RESULT,
  );

  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [pickedMemberId, setSelectedMemberId] = useState("");
  const [selectedType, setSelectedType] = useState<VctId | undefined>(credentialTypes[0]?.type);
  const [delivery, setDelivery] = useState<DeliveryMode>("DIGITAL");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const memberList = useQuery({
    queryKey: ["members", search],
    queryFn: () =>
      apiFetch(`/api/v1/members${search ? `?q=${encodeURIComponent(search)}` : ""}`, {
        schema: MembersResponse,
      }),
    placeholderData: keepPreviousData,
  });
  const members = memberList.data?.members ?? [];
  // Only a member that is on the screen can receive an offer.
  const member = members.find((m) => m.id === pickedMemberId) ?? members[0];
  const selectedMemberId = member?.id;

  const create = useMutation({
    mutationFn: async ({ body }: { body: CreateOfferRequest; recipientName: string; linked: boolean }) => {
      const offer = await apiFetch("/api/v1/offers", {
        method: "POST",
        body,
        schema: CreateOfferResponse,
      });
      return { ...offer, offerUrl: offer.offerUrl! };
    },
    onMutate: () => setCopied(false),
    onSuccess: () => client.invalidateQueries({ queryKey: ["credentials", "list"] }),
  });
  const result = create.data;
  const { data: issued } = useQuery({
    queryKey: ["credentials", result?.credentialId],
    queryFn: () =>
      apiFetch(`/api/v1/credentials/${result!.credentialId}`, { schema: CredentialDetailResponse }),
    enabled: result !== undefined,
    staleTime: 0,
    refetchInterval: ({ state }) =>
      !state.data || state.data.offer.state === "OPEN" ? CLAIM_POLL_MS : false,
  });
  const claimed = issued?.offer.state === "REDEEMED";

  function handleIssue() {
    if (!member || !selectedType) return;
    create.mutate({
      body: { memberId: member.id, vct: selectedType, channel: "DIGITAL" },
      recipientName: member.displayName,
      linked: member.walletLinked,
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

  if (!memberList.data) return <PortalState error={memberList.error} />;

  return (
      <div className="flex flex-col gap-6">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            {kind} / Issue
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
                {members.length === 0 && (
                  <p className="text-[13px] text-muted">Nobody matches this search.</p>
                )}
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
                        <p className="font-mono text-[12px] text-muted">{m.memberRef}</p>
                        <p className="text-[13px] text-muted">{memberMeta(m.attributes)}</p>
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
                {credentialTypes.map((ct) => {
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
                )
                  // Only the invite link has an API; the other channels are tier 2 (V-16).
                  .filter((opt) => isTier2Enabled() || opt.id === "DIGITAL")
                  .map((opt) => {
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
                        disabled={opt.id !== "DIGITAL"}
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
                  disabled={create.isPending || !member || !selectedType}
                  className="disabled:cursor-not-allowed disabled:opacity-45 inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-[8px] bg-accent px-6 text-[15px] font-semibold text-white transition-all hover:brightness-95 active:scale-[0.98]"
                >
                  {create.isPending ? "Creating…" : "Create invite link"}
                </button>
              </div>
            </section>
          </div>

          {/* Right confirmation panel — STRICTLY NO QR AND NO COUNTDOWN FOR DIRECT/DIGITAL */}
          <aside className="rounded-[12px] border border-line/12 bg-card p-6 lg:sticky lg:top-24">
            {create.error ? (
              <ErrorNotice error={create.error} />
            ) : !result ? (
              <div className="flex flex-col gap-2 text-[14px] text-muted">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em]">
                  Confirmation
                </p>
                <p className="text-ink font-semibold">Ready to issue</p>
                <p>
                  Choose a {config.memberSingular.toLowerCase()}, credential type, and delivery channel to see confirmation here.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4 enter-soft">
                <div>
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Invite link ready
                  </p>
                  <h3 className="mt-1 font-display text-[20px] font-semibold text-ink">
                    For {create.variables?.recipientName}
                  </h3>
                </div>
                <p className="text-[13.5px] text-muted">
                  {create.variables?.linked
                    ? "It is in the Activity of this person's wallet now. The link is only for another wallet. Valid until"
                    : "Send this one-time link to the holder. Valid until"}{" "}
                  <span className="font-mono font-semibold text-ink num">
                    {formatDate(result.expiresAt)}
                  </span>{" "}
                  (7 days).
                </p>
                <input
                  readOnly
                  value={result.offerUrl}
                  aria-label="Invite link"
                  className="min-h-[44px] w-full rounded-[8px] border border-line/15 bg-bg px-3 font-mono text-[12px] text-ink"
                />
                <button
                  type="button"
                  onClick={() => void copyLink(result.offerUrl)}
                  className="min-h-[44px] w-full cursor-pointer rounded-[8px] bg-ink px-4 text-[14px] font-semibold text-white hover:bg-ink/88"
                >
                  {copied ? "Invite link copied" : "Copy invite link"}
                </button>
                <div className="flex items-center justify-between gap-2 rounded-[10px] border border-line/10 bg-bg px-3.5 py-3">
                  <Pill tone={claimed ? "ok" : "accent"} dot={!claimed}>
                    {claimed ? "Added to wallet" : "Waiting to be claimed"}
                  </Pill>
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
  );
}
