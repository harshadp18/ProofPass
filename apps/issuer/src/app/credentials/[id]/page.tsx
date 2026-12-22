"use client";

import {
  CredentialDetailResponse,
  type CredentialStatusRequest,
  type RevocationReason,
} from "@proofpass/core/api/issuer";
import { VCT_DISPLAY_NAMES } from "@proofpass/core/vct";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { Pill, TxLink } from "@/components/IssuerPrimitives";
import { IssuerShell } from "@/components/IssuerShell";
import { ErrorNotice, PortalState } from "@/components/PortalState";
import { apiFetch, ApiError } from "@/lib/api-client";
import { findAttestation } from "@/lib/attestations";
import {
  CHANNEL_LABELS,
  formatDate,
  formatDateTime,
  OFFER_LABELS,
  stateLabel,
} from "@/lib/issuer-config";
import { useIssuer } from "@/lib/issuer-context";

const REASONS: Record<RevocationReason, string> = {
  LEFT_ORGANISATION: "Left the institution",
  ISSUED_IN_ERROR: "Issued in error",
  REPLACED: "Replaced by a new credential",
  OTHER: "Other",
};

export default function IssuerCredentialDetailPage() {
  return (
    <IssuerShell>
      <CredentialDetail />
    </IssuerShell>
  );
}

function CredentialDetail() {
  const { id } = useParams<{ id: string }>();
  const { kind, config } = useIssuer();
  const isBridge = kind === "BRIDGE";
  const client = useQueryClient();
  const url = `/api/v1/${isBridge ? "attestations" : "credentials"}/${encodeURIComponent(id)}`;
  const { data: record, error } = useQuery({
    queryKey: ["credentials", id],
    queryFn: async () =>
      isBridge ? findAttestation(id) : apiFetch(url, { schema: CredentialDetailResponse }),
    staleTime: 0,
  });
  const reload = () => client.invalidateQueries({ queryKey: ["credentials"] });
  const change = useMutation({
    mutationFn: (body: CredentialStatusRequest) =>
      apiFetch(`${url}/status`, { method: "POST", body }),
    onSettled: reload,
  });
  const cancelOffer = useMutation({
    mutationFn: (offerId: string) =>
      apiFetch(`/api/v1/offers/${encodeURIComponent(offerId)}/cancel`, { method: "POST" }),
    onSettled: reload,
  });
  const busy = change.isPending || cancelOffer.isPending;
  const actionError = change.error ?? cancelOffer.error;

  const revokeDialogRef = useRef<HTMLDialogElement | null>(null);
  const [reason, setReason] = useState<RevocationReason>(
    isBridge ? "ISSUED_IN_ERROR" : "LEFT_ORGANISATION",
  );
  const [typedConfirm, setTypedConfirm] = useState("");

  if (!record && !(error instanceof ApiError && [400, 404].includes(error.status)))
    return <PortalState error={error} />;
  if (!record) {
    return (
        <div className="rounded-[12px] border border-line/12 bg-card p-8 max-w-md">
          <h1 className="font-display text-[22px] font-bold text-ink">Credential not found</h1>
          <Link href="/" className="mt-4 inline-flex min-h-[44px] items-center font-semibold text-accent underline">
            Back to Credentials
          </Link>
        </div>
    );
  }

  const holderName = record.member.displayName;
  const typeLabel = VCT_DISPLAY_NAMES[record.vct];
  const department = config.departmentClaims
    .map((name) => record.claims[name])
    .find((value) => value !== undefined);
  const { offer } = record;
  const open = offer?.state === "OPEN";
  const offerDate = offer?.state === "REDEEMED" ? record.issuedAt : offer?.expiresAt;
  const offerStatus = offer && [
    OFFER_LABELS[offer.state],
    offerDate && `${open ? "valid until " : ""}${open ? formatDate(offerDate) : formatDateTime(offerDate)}`,
  ];
  if (offer?.state === "CANCELLED" || offer?.state === "LOCKED") offerStatus?.pop();

  function confirmRevoke() {
    if (typedConfirm !== "REVOKE") return;
    change.mutate({ action: "REVOKE", reason });
    setTypedConfirm("");
    revokeDialogRef.current?.close();
  }

  const secondary =
    "min-h-[44px] flex-1 cursor-pointer rounded-[8px] border border-line/18 bg-card px-4 text-[14px] font-semibold text-ink hover:border-line/40 disabled:cursor-not-allowed disabled:opacity-45";

  return (
    <>
      <div className="flex flex-col gap-6">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            {kind} / Credentials / {record.member.memberRef}
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
            {holderName} · {typeLabel}
          </h1>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px] lg:items-start">
          <div className="flex flex-col gap-6 rounded-[12px] border border-line/12 bg-card p-6">
            {!isBridge && (
            <section>
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                01 {config.memberSingular}
              </h2>
              <dl className="mt-3 divide-y divide-line/10 text-[14px]">
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">Name</dt>
                  <dd className="font-semibold text-ink">{holderName}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">{config.idLabel}</dt>
                  <dd className="font-mono text-ink">{record.member.memberRef}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">{config.departmentLabel}</dt>
                  <dd className="text-ink">{department ?? "—"}</dd>
                </div>
              </dl>
            </section>
            )}

            <section className={isBridge ? undefined : "border-t border-line/10 pt-5"}>
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                {isBridge ? "Credential" : "02 Credential"}
              </h2>
              <dl className="mt-3 divide-y divide-line/10 text-[14px]">
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted">State</dt>
                  <dd>
                    <Pill
                      tone={
                        record.state === "ISSUED"
                          ? "ok"
                          : record.state === "SUSPENDED"
                            ? "warn"
                            : record.state === "REVOKED" || record.state === "LOCKED"
                              ? "bad"
                              : "accent"
                      }
                    >
                      {stateLabel(record.state)}
                    </Pill>
                  </dd>
                </div>
                {record.channel && (
                  <div className="flex justify-between gap-4 py-3">
                    <dt className="text-muted">Channel</dt>
                    <dd className="text-ink">{CHANNEL_LABELS[record.channel]}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">Issued</dt>
                  <dd className="font-mono text-[13px] text-ink num">{record.issuedAt ? formatDateTime(record.issuedAt) : "—"}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">Expires</dt>
                  <dd className="font-mono text-[13px] text-ink num">{record.expiresAt ? formatDate(record.expiresAt) : "—"}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">Status index</dt>
                  <dd className="font-mono text-[13px] text-ink num">{record.statusIdx}</dd>
                </div>
                {offerStatus && (
                  <div className="flex justify-between gap-4 py-3">
                    <dt className="text-muted">Offer</dt>
                    <dd className="text-ink">{offerStatus.filter(Boolean).join(" · ")}</dd>
                  </div>
                )}
                {record.anchorTx && (
                  <div className="flex flex-wrap items-center justify-between gap-4 py-3">
                    <dt className="text-muted">Revocation anchored on Base Sepolia</dt>
                    <dd>
                      <TxLink txHash={record.anchorTx} />
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          </div>

          {/* Status actions */}
          <aside className="rounded-[12px] border border-line/12 bg-card p-6 flex flex-col gap-4">
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
              Status actions
            </p>
            <p className="text-[13.5px] leading-[20px] text-muted">
              Suspend pauses every proof made with this credential. Revoke is permanent.
            </p>
            {actionError && <ErrorNotice error={actionError} />}
            <div className="flex flex-wrap gap-2">
              {offer && record.state === "OFFERED" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => cancelOffer.mutate(offer.id)}
                  className={secondary}
                >
                  Cancel offer
                </button>
              )}
              {record.state === "SUSPENDED" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => change.mutate({ action: "REINSTATE" })}
                  className={secondary}
                >
                  Reinstate
                </button>
              )}
              {record.state === "ISSUED" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => change.mutate({ action: "SUSPEND" })}
                  className={secondary}
                >
                  Suspend
                </button>
              )}
              {(record.state === "ISSUED" || record.state === "SUSPENDED") && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setTypedConfirm("");
                    revokeDialogRef.current?.showModal();
                  }}
                  className="min-h-[44px] flex-1 cursor-pointer rounded-[8px] border border-bad/30 bg-bad/8 px-4 text-[14px] font-semibold text-bad hover:bg-bad/15 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Revoke
                </button>
              )}
            </div>
          </aside>
        </div>
      </div>

      <dialog
        ref={revokeDialogRef}
        onCancel={(e) => {
          e.preventDefault();
          revokeDialogRef.current?.close();
        }}
        className="m-auto w-[min(calc(100%-32px),440px)] rounded-[16px] border border-line/15 bg-card p-6 text-ink shadow-[0_24px_64px_rgb(26_26_26/0.22)] backdrop:bg-ink/45 backdrop:backdrop-blur-[2px] enter-soft"
      >
        <div className="flex flex-col gap-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Confirm
            </p>
            <h2 className="mt-1 font-display text-[22px] font-bold text-ink">
              Revoke credential
            </h2>
            <p className="mt-1.5 text-[14px] text-muted">
              {holderName} · {typeLabel}. Revoking is permanent.
            </p>
          </div>

          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
            Reason
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as RevocationReason)}
              className="pp-select block h-[44px] w-full rounded-[8px] border border-line/20 bg-card px-3.5 text-[14.5px] text-ink"
            >
              {Object.entries(REASONS)
                .filter(([value]) => !isBridge || value !== "LEFT_ORGANISATION")
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
            Type REVOKE to confirm
            <input
              value={typedConfirm}
              onChange={(e) => setTypedConfirm(e.target.value)}
              placeholder="REVOKE"
              autoComplete="off"
              className="min-h-[44px] rounded-[8px] border border-line/20 bg-card px-3.5 text-[15px] text-ink"
            />
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => revokeDialogRef.current?.close()}
              className="min-h-[44px] cursor-pointer rounded-[8px] border border-line/18 bg-card px-4 text-[14px] font-medium text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={typedConfirm !== "REVOKE"}
              onClick={confirmRevoke}
              className="min-h-[44px] cursor-pointer rounded-[8px] border border-bad/30 bg-bad/8 px-4 text-[14px] font-semibold text-bad disabled:cursor-not-allowed disabled:opacity-45"
            >
              Revoke
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
