"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { WalletShell } from "@/components/WalletShell";
import {
  Banner,
  Button,
  Card,
  ConfirmDialog,
  Details,
  EmptyState,
  LinkButton,
  Pill,
  Toggle,
} from "@/components/ui";
import { formatDisclosedValue } from "@/lib/share-summary";
import { useWalletStore } from "@/lib/store";
import {
  CLAIM_LABELS,
  formatDateTime,
  formatShortDate,
  isCredentialExpired,
  SOURCE_LABELS,
} from "@/lib/types";
import type { ClaimKey } from "@/lib/types";

export default function CredentialDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const credentials = useWalletStore((s) => s.credentials);
  const removeCredential = useWalletStore((s) => s.removeCredential);
  const showToast = useWalletStore((s) => s.showToast);

  const [showValues, setShowValues] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  const decodedId = decodeURIComponent(params.id);
  const credential = credentials.find((c) => c.id === decodedId);

  if (!credential) {
    return (
      <WalletShell focused backHref="/wallet" titlePill="Credential" maxWidth="lg">
        <EmptyState
          title="Credential not found"
          description="This credential is not stored in this wallet on this device."
          action={<LinkButton href="/wallet" variant="secondary">Back to wallet</LinkButton>}
        />
      </WalletShell>
    );
  }

  const expired = isCredentialExpired(credential.expiresAt);
  const claimEntries = Object.entries(credential.claims);

  async function handleRemove() {
    if (!credential) return;
    setRemoving(true);
    await removeCredential(credential.id);
    setConfirmOpen(false);
    showToast("Credential removed from this device");
    router.replace("/wallet");
  }

  return (
    <WalletShell
      focused
      backHref="/wallet"
      titlePill={credential.title}
      maxWidth="lg"
    >
      <Card surface="solid" padded="xl" className="flex flex-col gap-5 shadow-[0_10px_32px_rgb(26_26_26/0.07)]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line/10 pb-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              {credential.issuerKind}
            </p>
            <h1 className="mt-1 font-display text-[24px] font-bold leading-[30px] text-ink">
              {credential.title}
            </h1>
            <p className="mt-1 text-[14px] text-muted">
              {credential.issuerName} ·{" "}
              <span className="font-mono text-[12.5px]">{credential.issuerOrigin}</span>
            </p>
          </div>
          <Pill tone={expired ? "warn" : "neutral"}>
            {expired ? "Expired" : "Stored"}
          </Pill>
        </div>

        <dl className="grid grid-cols-2 gap-4 text-[13.5px]">
          <div>
            <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              Source
            </dt>
            <dd className="mt-0.5 font-medium text-ink">
              {SOURCE_LABELS[credential.source]}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              Valid until
            </dt>
            <dd className="mt-0.5 font-mono text-[12.5px] font-medium text-ink num">
              {formatShortDate(credential.expiresAt)}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              Issued
            </dt>
            <dd className="mt-0.5 font-mono text-[12.5px] font-medium text-ink num">
              {formatDateTime(credential.issuedAt)}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              Added to wallet
            </dt>
            <dd className="mt-0.5 font-mono text-[12.5px] font-medium text-ink num">
              {formatShortDate(credential.addedAt)}
            </dd>
          </div>
        </dl>

        {/* Show values toggle — OFF by default */}
        <div className="border-t border-line/10 pt-3">
          <Toggle
            label="Show values"
            description="Claim values stay hidden by default for privacy."
            checked={showValues}
            onChange={setShowValues}
          />

          <dl className="mt-2 divide-y divide-line/10 rounded-[10px] border border-line/10 bg-bg/50">
            {claimEntries.map(([key, value]) => (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[14px]"
              >
                <dt className="font-medium text-ink">
                  {CLAIM_LABELS[key as ClaimKey] ?? key}
                </dt>
                <dd className="font-mono text-[13px] text-ink">
                  {showValues ? formatDisclosedValue(key, value) : "••••••••"}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <Banner tone="info" animate={false}>
          Always shared when presenting: issuer, credential type, validity dates, a technical key, and a status reference.
        </Banner>

        <Details summary="Technical details">
          <dl className="grid grid-cols-1 gap-2 font-mono text-[12px]">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Signing key (kid)</dt>
              <dd className="text-ink">{credential.kid}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Status index</dt>
              <dd className="text-ink num">{credential.statusIndex}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Reference ID</dt>
              <dd className="text-ink">{credential.holderRef}</dd>
            </div>
            <div className="flex flex-col gap-0.5 pt-1">
              <dt className="text-muted">SD-JWT digest</dt>
              <dd className="break-all text-ink">{credential.sdJwtDigest}</dd>
            </div>
          </dl>
        </Details>

        <div className="border-t border-line/10 pt-4">
          <Button
            variant="danger"
            fullWidth
            onClick={() => setConfirmOpen(true)}
          >
            Remove from this device
          </Button>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        title="Remove credential"
        description={`Remove "${credential.title}" from ${credential.issuerName} on this device? This does not revoke it at the issuer.`}
        confirmLabel="Remove"
        loading={removing}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleRemove()}
      />
    </WalletShell>
  );
}
