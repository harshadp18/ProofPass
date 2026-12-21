"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { Pill, TxLink } from "@/components/IssuerPrimitives";
import { IssuerShell } from "@/components/IssuerShell";
import { getIssuerConfig, useIssuerStore } from "@/lib/issuer-store";

function IssuerCredentialDetailInner() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const records = useIssuerStore((s) => s.records);
  const updateState = useIssuerStore((s) => s.updateState);
  const record = records.find((r) => r.id === id);

  const revokeDialogRef = useRef<HTMLDialogElement | null>(null);
  const [reason, setReason] = useState("Left the institution");
  const [typedConfirm, setTypedConfirm] = useState("");

  if (!record) {
    return (
      <IssuerShell>
        <div className="rounded-[12px] border border-line/12 bg-card p-8 max-w-md">
          <h1 className="font-display text-[22px] font-bold text-ink">Credential not found</h1>
          <Link href="/" className="mt-4 inline-flex min-h-[44px] items-center font-semibold text-accent underline">
            Back to Credentials
          </Link>
        </div>
      </IssuerShell>
    );
  }

  const config = getIssuerConfig(record.kind);

  function handleSuspend() {
    if (!record) return;
    updateState(
      record.id,
      "SUSPENDED",
      "0x8e1d4a7c220fb92e3a10d50c1234567890abcdef1234567890abcdef1234b07a",
    );
  }

  function handleReinstate() {
    if (!record) return;
    updateState(record.id, "ISSUED");
  }

  function confirmRevoke() {
    if (!record || typedConfirm !== "REVOKE") return;
    updateState(
      record.id,
      "REVOKED",
      "0x3a9c0018df91b22014c0112233445566778899aabbccddeeff00112233447e44",
    );
    setTypedConfirm("");
    revokeDialogRef.current?.close();
  }

  return (
    <IssuerShell>
      <div className="flex flex-col gap-6">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            {config.kind} / Credentials / {record.refId}
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
            {record.holderName} · {record.typeLabel}
          </h1>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px] lg:items-start">
          <div className="flex flex-col gap-6 rounded-[12px] border border-line/12 bg-card p-6">
            <section>
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                01 {config.memberSingular}
              </h2>
              <dl className="mt-3 divide-y divide-line/10 text-[14px]">
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">Name</dt>
                  <dd className="font-semibold text-ink">{record.holderName}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">{config.idLabel}</dt>
                  <dd className="font-mono text-ink">{record.refId}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">{config.departmentLabel}</dt>
                  <dd className="text-ink">{record.detailMeta}</dd>
                </div>
              </dl>
            </section>

            <section className="border-t border-line/10 pt-5">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                02 Credential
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
                      {record.state.replaceAll("_", " ")}
                    </Pill>
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">Channel</dt>
                  <dd className="text-ink">{record.channel}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">Issued</dt>
                  <dd className="font-mono text-[13px] text-ink num">{record.issuedAt ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">Expires</dt>
                  <dd className="font-mono text-[13px] text-ink num">{record.expiresAt ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">Status index</dt>
                  <dd className="font-mono text-[13px] text-ink num">{record.statusIndex}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-muted">Offer</dt>
                  <dd className="text-ink">{record.offerStatus}</dd>
                </div>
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
              Suspend pauses every proof made with this credential. Revoke is permanent. Both are written to Base Sepolia.
            </p>
            <div className="flex flex-wrap gap-2">
              {record.state === "SUSPENDED" ? (
                <button
                  type="button"
                  onClick={handleReinstate}
                  className="min-h-[44px] flex-1 cursor-pointer rounded-[8px] border border-line/18 bg-card px-4 text-[14px] font-semibold text-ink hover:border-line/40"
                >
                  Reinstate
                </button>
              ) : (
                record.state !== "REVOKED" && (
                  <button
                    type="button"
                    onClick={handleSuspend}
                    className="min-h-[44px] flex-1 cursor-pointer rounded-[8px] border border-line/18 bg-card px-4 text-[14px] font-semibold text-ink hover:border-line/40"
                  >
                    Suspend
                  </button>
                )
              )}
              {record.state !== "REVOKED" && (
                <button
                  type="button"
                  onClick={() => {
                    setTypedConfirm("");
                    revokeDialogRef.current?.showModal();
                  }}
                  className="min-h-[44px] flex-1 cursor-pointer rounded-[8px] border border-bad/30 bg-bad/8 px-4 text-[14px] font-semibold text-bad hover:bg-bad/15"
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
              {record.holderName} · {record.typeLabel}. Revoking is permanent and is written to Base Sepolia.
            </p>
          </div>

          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
            Reason
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="pp-select block h-[44px] w-full rounded-[8px] border border-line/20 bg-card px-3.5 text-[14.5px] text-ink"
            >
              <option value="Left the institution">Left the institution</option>
              <option value="Issued in error">Issued in error</option>
              <option value="Key or copy compromised">Key or copy compromised</option>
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
    </IssuerShell>
  );
}

export default function IssuerCredentialDetailPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <IssuerCredentialDetailInner />
    </Suspense>
  );
}
