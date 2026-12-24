"use client";

import { AdminIssuersResponse, AdminVerifiersResponse } from "@proofpass/core/api/platform";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { z } from "zod";
import { AdminNav } from "@/components/AdminNav";
import { PortalState } from "@/components/PortalState";
import { TxLink, truncateHash } from "@/components/TxLink";
import { Banner, Button, ConfirmDialog, LinkButton, Pill, Toast } from "@/components/ui";
import { apiFetch, messageOf } from "@/lib/api-client";
import { formatShortDate } from "@/lib/types";

type IssuerRecord = z.infer<typeof AdminIssuersResponse>["items"][number];
type VerifierAccount = z.infer<typeof AdminVerifiersResponse>["items"][number];

type PendingAction =
  | { kind: "approve-verifier"; target: VerifierAccount }
  | { kind: "suspend-verifier"; target: VerifierAccount }
  | { kind: "toggle-issuer"; target: IssuerRecord };

const LISTS = {
  issuers: { url: "/api/v1/admin/issuers", schema: AdminIssuersResponse },
  verifiers: { url: "/api/v1/admin/verifiers", schema: AdminVerifiersResponse },
};

function send(action: PendingAction): Promise<void> {
  const { kind, target } = action;
  if (kind === "toggle-issuer")
    return apiFetch(`${LISTS.issuers.url}/${target.id}/state`, {
      method: "POST",
      body: { active: target.state !== "ACTIVE" },
    });
  const step = kind === "approve-verifier" ? "approve" : "suspend";
  return apiFetch(`${LISTS.verifiers.url}/${target.id}/${step}`, { method: "POST" });
}

export default function AdminApprovalsPage() {
  return (
    <AdminNav>
      <Approvals />
    </AdminNav>
  );
}

function Approvals() {
  const client = useQueryClient();
  const verifierList = useQuery({
    queryKey: ["admin", "verifiers"],
    queryFn: () => apiFetch(LISTS.verifiers.url, { schema: LISTS.verifiers.schema }),
  });
  const issuerList = useQuery({
    queryKey: ["admin", "issuers"],
    queryFn: () => apiFetch(LISTS.issuers.url, { schema: LISTS.issuers.schema }),
  });
  const verifiers = verifierList.data?.items;
  const issuers = issuerList.data?.items;

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: send,
    onSuccess: (_, { kind, target }) => {
      const done =
        kind === "approve-verifier"
          ? "approved"
          : kind === "suspend-verifier" || target.state === "ACTIVE"
            ? "suspended"
            : "reactivated";
      setToastMsg(`${target.name} ${done}`);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["admin"] }),
  });

  const sortedVerifiers = useMemo(() => {
    const rank = { PENDING_APPROVAL: 0, PENDING_DOMAIN: 1, ACTIVE: 2, SUSPENDED: 3 };
    return [...(verifiers ?? [])].sort((a, b) => rank[a.state] - rank[b.state]);
  }, [verifiers]);

  if (!verifiers || !issuers)
    return <PortalState error={verifierList.error ?? issuerList.error} />;

  const pendingCount = verifiers.filter((v) => v.state === "PENDING_APPROVAL").length;

  function confirmAction() {
    if (pendingAction) change.mutate(pendingAction);
    setPendingAction(null);
  }

  return (
    <>
      <div className="flex flex-col gap-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Admin / Approvals
            </p>
            <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
              Approvals
            </h1>
          </div>
          <LinkButton href="/admin/issuers/new" variant="primary">
            + Register issuer
          </LinkButton>
        </div>

        {change.isPending && (
          <Banner tone="info">
            {change.variables.kind === "toggle-issuer"
              ? "Waiting for confirmation on Base Sepolia…"
              : "Saving…"}
          </Banner>
        )}
        {change.error && <Banner tone="bad">{messageOf(change.error)}</Banner>}

        {/* 01 Verifiers */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[11px] font-semibold text-muted num">01</span>
            <h2 className="font-display text-[17px] font-semibold text-ink">Verifiers</h2>
            {pendingCount > 0 && (
              <Pill tone="warn" size="sm">
                {pendingCount} Pending
              </Pill>
            )}
          </div>

          {/* Mobile (< md): Stacked verifier cards — zero horizontal scrolling */}
          <ul className="flex flex-col gap-3 md:hidden" aria-label="Verifiers">
            {sortedVerifiers.map((ver) => (
              <li
                key={ver.id}
                className="flex flex-col gap-3 rounded-[12px] border border-line/12 bg-card p-4 shadow-[0_1px_2px_rgb(26_26_26/0.03)]"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-display text-[16px] font-semibold leading-[21px] text-ink">
                      {ver.name}
                    </p>
                    <Pill
                      size="sm"
                      className="shrink-0"
                      tone={
                        ver.state === "ACTIVE"
                          ? "ok"
                          : ver.state === "PENDING_APPROVAL"
                            ? "warn"
                            : ver.state === "SUSPENDED"
                              ? "bad"
                              : "neutral"
                      }
                    >
                      {ver.state.replaceAll("_", " ")}
                    </Pill>
                  </div>
                  <p className="break-all font-mono text-[12px] text-muted">
                    {ver.domain}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/10 pt-2.5">
                  <span className="font-mono text-[11.5px] text-muted num">
                    {ver.domainVerifiedAt
                      ? `Verified ${formatShortDate(ver.domainVerifiedAt)}`
                      : "Domain not verified"}
                  </span>
                  {ver.state === "PENDING_APPROVAL" ? (
                    <Button
                      variant="obsidian"
                      disabled={change.isPending}
                      onClick={() =>
                        setPendingAction({ kind: "approve-verifier", target: ver })
                      }
                    >
                      Approve
                    </Button>
                  ) : ver.state === "ACTIVE" ? (
                    <Button
                      variant="danger"
                      disabled={change.isPending}
                      onClick={() =>
                        setPendingAction({ kind: "suspend-verifier", target: ver })
                      }
                    >
                      Suspend
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>

          {/* Desktop/Tablet (md+): Existing table unchanged */}
          <div className="hidden overflow-x-auto rounded-[12px] border border-line/12 bg-card md:block">
            <table className="w-full min-w-[680px] border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-line/10 bg-bg/60 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Domain</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3">Domain verified</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/10">
                {sortedVerifiers.map((ver) => (
                  <tr key={ver.id}>
                    <td className="px-4 py-3.5 font-semibold text-ink">{ver.name}</td>
                    <td className="px-4 py-3.5 font-mono text-[12.5px] text-ink">
                      {ver.domain}
                    </td>
                    <td className="px-4 py-3.5">
                      <Pill
                        size="sm"
                        tone={
                          ver.state === "ACTIVE"
                            ? "ok"
                            : ver.state === "PENDING_APPROVAL"
                              ? "warn"
                              : ver.state === "SUSPENDED"
                                ? "bad"
                                : "neutral"
                        }
                      >
                        {ver.state.replaceAll("_", " ")}
                      </Pill>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[12px] text-muted num whitespace-nowrap">
                      {ver.domainVerifiedAt ? formatShortDate(ver.domainVerifiedAt) : "—"}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {ver.state === "PENDING_APPROVAL" ? (
                        <Button
                          variant="obsidian"
                          disabled={change.isPending}
                          onClick={() =>
                            setPendingAction({ kind: "approve-verifier", target: ver })
                          }
                        >
                          Approve
                        </Button>
                      ) : ver.state === "ACTIVE" ? (
                        <Button
                          variant="danger"
                          disabled={change.isPending}
                          onClick={() =>
                            setPendingAction({ kind: "suspend-verifier", target: ver })
                          }
                        >
                          Suspend
                        </Button>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 02 Issuers (includes Kind column + Base Sepolia TxLink) */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[11px] font-semibold text-muted num">02</span>
            <h2 className="font-display text-[17px] font-semibold text-ink">Issuers</h2>
          </div>

          {/* Mobile (< md): Stacked issuer cards — zero horizontal scrolling */}
          <ul className="flex flex-col gap-3 md:hidden" aria-label="Issuers">
            {issuers.map((iss) => (
              <li
                key={iss.id}
                className="flex flex-col gap-3 rounded-[12px] border border-line/12 bg-card p-4 shadow-[0_1px_2px_rgb(26_26_26/0.03)]"
              >
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-display text-[16px] font-semibold leading-[21px] text-ink">
                      {iss.name}
                    </p>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      <Pill tone="neutral" size="sm">
                        {iss.kind}
                      </Pill>
                      <Pill tone={iss.state === "ACTIVE" ? "ok" : "warn"} size="sm">
                        {iss.state}
                      </Pill>
                    </div>
                  </div>
                  <p className="break-all font-mono text-[12px] text-muted">
                    {iss.origin}
                  </p>
                </div>

                <dl className="grid grid-cols-1 gap-2 rounded-[8px] border border-line/10 bg-bg/60 px-3 py-2.5 text-[12.5px]">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                      Controller
                    </dt>
                    <dd className="font-mono text-ink">{truncateHash(iss.controllerAddress)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                      Registration tx
                    </dt>
                    <dd>
                      {iss.registerTx ? <TxLink txHash={iss.registerTx} className="min-h-0" /> : "—"}
                    </dd>
                  </div>
                </dl>

                <div className="flex justify-end border-t border-line/10 pt-2">
                  <Button
                    variant={iss.state === "ACTIVE" ? "danger" : "secondary"}
                    disabled={change.isPending}
                    onClick={() =>
                      setPendingAction({ kind: "toggle-issuer", target: iss })
                    }
                  >
                    {iss.state === "ACTIVE" ? "Suspend" : "Reactivate"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>

          {/* Desktop/Tablet (md+): Existing table unchanged */}
          <div className="hidden overflow-x-auto rounded-[12px] border border-line/12 bg-card md:block">
            <table className="w-full min-w-[780px] border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-line/10 bg-bg/60 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Kind</th>
                  <th className="px-4 py-3">Origin</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3">Controller</th>
                  <th className="px-4 py-3">Registration tx</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/10">
                {issuers.map((iss) => (
                  <tr key={iss.id}>
                    <td className="px-4 py-3.5 font-semibold text-ink">{iss.name}</td>
                    <td className="px-4 py-3.5">
                      <Pill tone="neutral" size="sm">
                        {iss.kind}
                      </Pill>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[12px] text-ink">
                      {iss.origin}
                    </td>
                    <td className="px-4 py-3.5">
                      <Pill tone={iss.state === "ACTIVE" ? "ok" : "warn"} size="sm">
                        {iss.state}
                      </Pill>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[12px] text-muted">
                      {truncateHash(iss.controllerAddress)}
                    </td>
                    <td className="px-4 py-3.5">
                      {iss.registerTx ? <TxLink txHash={iss.registerTx} /> : <span className="text-muted">—</span>}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Button
                        variant={iss.state === "ACTIVE" ? "danger" : "secondary"}
                        disabled={change.isPending}
                        onClick={() =>
                          setPendingAction({ kind: "toggle-issuer", target: iss })
                        }
                      >
                        {iss.state === "ACTIVE" ? "Suspend" : "Reactivate"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        title={
          pendingAction?.kind === "approve-verifier"
            ? "Approve verifier"
            : pendingAction?.kind === "suspend-verifier"
              ? "Suspend verifier"
              : pendingAction?.target.state === "ACTIVE"
                ? "Suspend issuer"
                : "Reactivate issuer"
        }
        description={
          pendingAction?.kind === "approve-verifier"
            ? pendingAction.target.domainVerifiedAt
              ? `Approve ${pendingAction.target.name} (${pendingAction.target.domain}) to display as a Verified domain inside user wallets?`
              : `Approve ${pendingAction.target.name} (${pendingAction.target.domain})? Its domain is not verified, so wallets will tell their holders not to share.`
            : pendingAction?.kind === "suspend-verifier"
              ? `Suspend ${pendingAction.target.name}? They will no longer be able to create new verification requests.`
              : `Update ${pendingAction?.target.name ?? ""} status on Base Sepolia?`
        }
        variant={pendingAction?.kind === "approve-verifier" ? "primary" : "danger"}
        confirmLabel={
          pendingAction?.kind === "approve-verifier"
            ? "Approve"
            : pendingAction?.kind === "suspend-verifier"
              ? "Suspend"
              : pendingAction?.target.state === "ACTIVE"
                ? "Suspend"
                : "Reactivate"
        }
        onCancel={() => setPendingAction(null)}
        onConfirm={confirmAction}
      />

      <Toast message={toastMsg} onDismiss={() => setToastMsg(null)} />
    </>
  );
}
