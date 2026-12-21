"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { WalletShell } from "@/components/WalletShell";
import { Banner, Button, Card, Countdown, LinkButton, Pill } from "@/components/ui";
import { CheckIcon } from "@/components/ui/icons";
import { extractOfferFromHash } from "@/lib/links";
import { buildMockOffer } from "@/lib/mocks";
import {
  clearPendingOffer,
  readPendingOffer,
  savePendingOffer,
  useWalletStore,
} from "@/lib/store";
import { CLAIM_LABELS, formatDateTime } from "@/lib/types";
import type { ClaimKey, DirectOffer, StoredCredential } from "@/lib/types";

function WalletOfferInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialized = useWalletStore((s) => s.initialized);
  const vaultExists = useWalletStore((s) => s.vaultExists);
  const unlocked = useWalletStore((s) => s.unlocked);
  const hydrate = useWalletStore((s) => s.hydrate);
  const addCredential = useWalletStore((s) => s.addCredential);
  const consumeDirectOffer = useWalletStore((s) => s.consumeDirectOffer);
  const showToast = useWalletStore((s) => s.showToast);

  const mockScenario = searchParams.get("mock");
  const directId = searchParams.get("direct");
  const issParam = searchParams.get("iss");

  const [offer, setOffer] = useState<DirectOffer | null>(null);
  const [adding, setAdding] = useState(false);

  // Immediately strip sensitive #o= fragment into sessionStorage before any redirect
  useEffect(() => {
    if (typeof window === "undefined") return;
    const fromHash = extractOfferFromHash(window.location.hash);
    if (fromHash) {
      savePendingOffer({
        offerId: fromHash.offerId,
        code: fromHash.code,
        issuerOrigin: issParam ?? fromHash.issuerOrigin ?? "demo-college.example",
        issuerName: "Demo College of Engineering",
        directId: directId ?? undefined,
      });
      // Strip hash fragment cleanly — never leak #o= in URL or ?next=
      const cleanUrl = `${window.location.pathname}${window.location.search}`;
      window.history.replaceState(null, "", cleanUrl);
    } else if (directId && issParam) {
      savePendingOffer({
        offerId: directId,
        issuerOrigin: issParam,
        issuerName:
          issParam.includes("builders")
            ? "Demo Builders Club"
            : issParam.includes("corp")
              ? "Demo Corp Technologies"
              : "Demo College of Engineering",
        directId,
      });
    }
  }, [directId, issParam]);

  useEffect(() => {
    if (!initialized) void hydrate();
  }, [initialized, hydrate]);

  useEffect(() => {
    if (!initialized) return;
    if (!vaultExists) {
      router.replace("/wallet/setup?next=/wallet/offer");
    } else if (!unlocked) {
      router.replace("/wallet/unlock?next=/wallet/offer");
    }
  }, [initialized, vaultExists, unlocked, router]);

  useEffect(() => {
    const pending = readPendingOffer();
    setOffer(buildMockOffer(mockScenario, directId ?? pending?.directId));
  }, [mockScenario, directId]);

  if (!initialized || !unlocked) {
    return (
      <div className="relative min-h-dvh flex items-center justify-center p-6">
        <Backdrop variant="ambient" position="fixed" />
        <Card surface="glass" padded="lg" className="text-center">
          <span className="inline-block h-6 w-6 rounded-full border-2 border-ink/20 border-t-accent spin-soft" />
          <p className="mt-3 text-[14px] text-muted">Securing offer link…</p>
        </Card>
      </div>
    );
  }

  const isUnknownIssuer = mockScenario === "ISSUER_UNKNOWN";
  const isExpired = mockScenario === "OFFER_EXPIRED";
  const isAlreadyRedeemed = mockScenario === "ALREADY_REDEEMED";
  const isLocked = mockScenario === "LOCKED";
  const blocked = isUnknownIssuer || isExpired || isAlreadyRedeemed || isLocked;

  async function handleAdd() {
    if (!offer || blocked || adding) return;
    setAdding(true);
    const cred: StoredCredential = {
      id: `cred-${offer.credentialType.toLowerCase()}-${Date.now()}`,
      type: offer.credentialType,
      title: offer.title,
      issuerName: offer.issuerName,
      issuerOrigin: offer.issuerOrigin,
      issuerKind: offer.issuerKind,
      kid: `${offer.issuerKind.slice(0, 3).toLowerCase()}-2026-01`,
      statusIndex: Math.floor(1100 + Math.random() * 800),
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      addedAt: new Date().toISOString(),
      source: offer.source,
      holderRef: "HOLDER-2026",
      claims: offer.sampleClaims,
      sdJwtDigest: `sha256:${Math.random().toString(16).slice(2).padEnd(32, "0")}`,
    };

    await addCredential(cred, offer.issuerOrigin);
    consumeDirectOffer(offer.directId ?? offer.id);
    clearPendingOffer();
    showToast("Credential added to your wallet");
    router.replace("/wallet");
  }

  function handleCancel() {
    clearPendingOffer();
    router.replace("/wallet");
  }

  return (
    <WalletShell
      focused
      backHref="/wallet"
      titlePill="Credential offer"
      maxWidth="lg"
    >
      {offer && (
        <Card surface="solid" padded="xl" className="shadow-[0_12px_36px_rgb(26_26_26/0.08)]">
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
            {offer.source === "DIRECT" ? "Direct offer" : "Credential offer"}
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
            Add a credential
          </h1>

          <div className="mt-5 flex flex-wrap items-start justify-between gap-3 border-b border-line/10 pb-4">
            <div>
              <p className="text-[15px] font-semibold text-ink">{offer.issuerName}</p>
              <p className="mt-0.5 font-mono text-[12.5px] text-muted">
                {offer.issuerOrigin}
              </p>
            </div>
            <Pill tone={isUnknownIssuer ? "bad" : "ok"} size="sm">
              {isUnknownIssuer ? "Unknown issuer" : "Verified issuer"}
            </Pill>
          </div>

          {isUnknownIssuer && (
            <Banner tone="bad" title="Issuer not registered" className="mt-4">
              This issuer is not registered on Base Sepolia. Do not add this credential.
            </Banner>
          )}
          {isAlreadyRedeemed && (
            <Banner tone="warn" title="Already redeemed" className="mt-4">
              This invite link has already been used. Ask the issuer for a new offer if needed.
            </Banner>
          )}
          {isExpired && (
            <Banner tone="warn" title="Offer expired" className="mt-4">
              This offer has expired. Ask {offer.issuerName} to send a new one.
            </Banner>
          )}
          {isLocked && (
            <Banner tone="bad" title="Offer locked" className="mt-4">
              Too many failed claim attempts locked this offer. Contact {offer.issuerName}.
            </Banner>
          )}

          <h2 className="mt-5 font-display text-[22px] font-semibold leading-[28px] text-ink">
            {offer.title}
          </h2>
          <p className="mt-3 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
            It can prove:
          </p>

          <ul className="mt-2 divide-y divide-line/10">
            {offer.provableClaims.map((key: ClaimKey) => (
              <li key={key} className="flex items-center justify-between gap-3 py-2.5">
                <span className="inline-flex items-center gap-2 text-[14.5px] text-ink">
                  <CheckIcon size={15} className="text-accent" />
                  <span>{CLAIM_LABELS[key] ?? key}</span>
                </span>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.07em] text-muted">
                  Provable
                </span>
              </li>
            ))}
          </ul>

          {!isExpired && offer.source === "DIGITAL" && (
            <div className="mt-4 rounded-[10px] border border-line/10 bg-bg px-4 py-3">
              <Countdown
                expiresAt={offer.expiresAt}
                label={`Expires ${formatDateTime(offer.expiresAt)}`}
              />
            </div>
          )}

          {offer.source === "DIRECT" && !isExpired && (
            <div className="mt-4 rounded-[10px] border border-line/10 bg-bg px-4 py-3 text-[13px] text-muted">
              Sent directly to your linked mailbox. Valid until{" "}
              <span className="font-mono font-medium text-ink num">
                {formatDateTime(offer.expiresAt)}
              </span>
              .
            </div>
          )}

          <p className="mt-4 text-[13px] leading-[19px] text-muted">
            Nothing is shared when you add it. You choose what to share each time a verifier asks.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              variant="primary"
              loading={adding}
              disabled={blocked}
              onClick={() => void handleAdd()}
            >
              Add to my wallet
            </Button>
            <Button variant="secondary" onClick={handleCancel}>
              Cancel
            </Button>
            {blocked && (
              <LinkButton href="/wallet" variant="ghost">
                Back to wallet
              </LinkButton>
            )}
          </div>
        </Card>
      )}
    </WalletShell>
  );
}

export default function WalletOfferPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <WalletOfferInner />
    </Suspense>
  );
}
