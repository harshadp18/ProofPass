"use client";

import { useState } from "react";
import { WalletShell } from "@/components/WalletShell";
import {
  Button,
  Card,
  ConfirmDialog,
  Countdown,
  EmptyState,
  LinkButton,
  Pill,
  SegmentedControl,
} from "@/components/ui";
import { InboxIcon, LockIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { getOutcomeMeta } from "@/lib/result-view";
import { formatDateTime, formatShortDate } from "@/lib/types";
import { useInbox } from "@/lib/wallet/inbox";
import { inboxOfferPath } from "@/lib/wallet/links";
import { useWalletStore } from "@/lib/wallet/store";
import { useIsSynced } from "@/lib/wallet/sync";
import { claimLabel } from "@/lib/wallet/view";

type ActivityTab = "inbox" | "history";

export default function WalletActivityPage() {
  const { requests: activeRequests, offers: activeOffers } = useInbox();
  const receipts = useWalletStore((s) => s.receipts);
  const synced = useIsSynced();
  const removeReceipt = useWalletStore((s) => s.removeReceipt);
  const clearReceipts = useWalletStore((s) => s.clearReceipts);
  const showToast = useWalletStore((s) => s.showToast);

  const [tab, setTab] = useState<ActivityTab>("inbox");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  /** An expired request leaves the list at once. */
  const [, setExpired] = useState(0);

  const inboxTotal = activeOffers.length + activeRequests.length;

  return (
    <WalletShell maxWidth="5xl">
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[28px] font-bold leading-[32px] tracking-[-0.02em] text-ink md:text-[32px]">
              Activity
            </h1>
            <Pill tone="obsidian" size="sm" className="num">
              {String(tab === "inbox" ? inboxTotal : receipts.length).padStart(2, "0")}{" "}
              {tab === "inbox" ? "Waiting" : "Records"}
            </Pill>
          </div>

          {tab === "history" && receipts.length > 0 && (
            <Button
              variant="secondary"
              shape="pill"
              onClick={() => setConfirmClearOpen(true)}
            >
              Delete all
            </Button>
          )}
        </div>

        {/* Centered Inbox | History SegmentedControl */}
        <div className="flex justify-center">
          <SegmentedControl
            ariaLabel="Activity section"
            value={tab}
            onChange={setTab}
            options={[
              { value: "inbox", label: "Inbox", badge: inboxTotal },
              { value: "history", label: "History" },
            ]}
            className="w-full max-w-sm"
          />
        </div>

        {tab === "inbox" ? (
          inboxTotal === 0 ? (
            <EmptyState
              icon={<InboxIcon size={22} />}
              title="Nothing waiting for you."
              description="New credentials from your college and verification requests appear here by themselves."
            />
          ) : (
            <div className="flex flex-col gap-8">
              {/* Offers for you */}
              {activeOffers.length > 0 && (
                <section className="flex flex-col gap-3">
                  <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink">
                    Offers for you
                  </h2>
                  <div
                    className={cn(
                      "grid grid-cols-1 gap-4",
                      activeOffers.length > 1 ? "md:grid-cols-2" : "mx-auto w-full max-w-2xl",
                    )}
                  >
                    {activeOffers.map((offer) => (
                      <Card
                        key={offer.offerId}
                        surface="solid"
                        padded="xl"
                        className="flex flex-col gap-3.5 enter-soft shadow-[0_6px_24px_rgb(26_26_26/0.06)]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[13.5px] font-medium text-muted">
                              {offer.issuerName}
                            </p>
                            <h3 className="mt-0.5 font-display text-[22px] font-semibold text-ink">
                              {offer.vctDisplayName}
                            </h3>
                          </div>
                          <Pill tone="ok" size="sm">
                            Verified issuer
                          </Pill>
                        </div>

                        <p className="text-[14px] leading-[20px] text-muted">
                          Can prove:{" "}
                          <span className="text-ink">
                            {offer.claimNames
                              .map(claimLabel)
                              .join(", ")}
                          </span>
                        </p>

                        <p className="font-mono text-[12px] text-muted num">
                          Expires {formatShortDate(offer.expiresAt)}
                        </p>

                        <div className="mt-auto pt-1">
                          <LinkButton
                            href={inboxOfferPath(offer.iss, offer.offerId)}
                            variant="primary"
                            size="lg"
                            fullWidth
                          >
                            Add to my wallet
                          </LinkButton>
                        </div>
                      </Card>
                    ))}
                  </div>
                </section>
              )}

              {/* Requests that arrived or that you opened */}
              {activeRequests.length > 0 && (
                <section className="flex flex-col gap-3">
                  <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink">
                    Requests for you
                  </h2>
                  <div
                    className={cn(
                      "grid grid-cols-1 gap-4",
                      activeRequests.length > 1 ? "md:grid-cols-2" : "mx-auto w-full max-w-2xl",
                    )}
                  >
                    {activeRequests.map((req) => (
                      <Card
                        key={req.requestId}
                        surface="solid"
                        padded="xl"
                        className="flex flex-col gap-3.5 enter-soft shadow-[0_6px_24px_rgb(26_26_26/0.06)]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-display text-[19px] font-semibold text-ink">
                              {req.verifierName}
                            </p>
                            <p className="font-mono text-[12.5px] text-muted">
                              {req.verifierDomain}
                            </p>
                          </div>
                          <Pill tone="accent" dot size="sm">
                            Open
                          </Pill>
                        </div>

                        <p className="text-[14.5px] text-ink">{req.purpose}</p>

                        <div className="rounded-[8px] border border-line/10 bg-bg px-3.5 py-2.5">
                          <Countdown
                            expiresAt={req.expiresAt}
                            label="Expires in"
                            onExpire={() => setExpired((n) => n + 1)}
                          />
                        </div>

                        <LinkButton
                          href={`/wallet/r/${encodeURIComponent(req.requestId)}`}
                          variant="obsidian"
                          size="lg"
                          fullWidth
                        >
                          Review
                        </LinkButton>
                      </Card>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )
        ) : receipts.length === 0 ? (
          <EmptyState
            icon={<InboxIcon size={22} />}
            title="No sharing history yet"
            description={
              synced
                ? "When you approve or decline a verification request, a receipt is stored. Encrypted, and synced to your devices."
                : "When you approve or decline a verification request, a receipt is stored only on this device."
            }
          />
        ) : (
          <div className="flex flex-col gap-4">
            {/* Mobile (< md): Stacked receipt cards — zero horizontal scrolling */}
            <ul className="flex flex-col gap-3 md:hidden" aria-label="Sharing history">
              {receipts.map((row) => {
                const meta = getOutcomeMeta(row.outcome);
                return (
                  <li key={row.id}>
                    <Card surface="solid" padded="md" className="flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-display text-[16px] font-semibold leading-[21px] text-ink">
                            {row.verifierName}
                          </p>
                          <p className="mt-0.5 text-[13px] leading-[18px] text-muted">
                            {row.purpose}
                          </p>
                        </div>
                        <Pill tone={meta.tone} size="sm">
                          {meta.word}
                        </Pill>
                      </div>

                      <div className="rounded-[8px] border border-line/10 bg-bg/60 px-3 py-2">
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                          Shared
                        </p>
                        <p className="mt-0.5 text-[13.5px] text-ink">
                          {row.disclosedClaimNames.length > 0
                            ? row.disclosedClaimNames.map(claimLabel).join(", ")
                            : "Nothing shared"}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-line/10 pt-2">
                        <span className="font-mono text-[11.5px] text-muted num">
                          {formatDateTime(row.createdAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void removeReceipt(row.id);
                            showToast("Receipt deleted");
                          }}
                          className="inline-flex min-h-[44px] cursor-pointer items-center px-2 text-[13px] font-semibold text-bad hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>

            {/* Desktop/Tablet (md+): Spacious full-width table */}
            <div className="hidden overflow-hidden rounded-[12px] border border-line/12 bg-card shadow-[0_6px_24px_rgb(26_26_26/0.05)] md:block">
              <table className="w-full border-collapse text-left text-[14.5px]">
                <thead>
                  <tr className="border-b border-line/10 bg-bg/60 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    <th className="px-6 py-4">Verifier</th>
                    <th className="px-6 py-4">Shared</th>
                    <th className="px-6 py-4">Outcome</th>
                    <th className="px-6 py-4">When</th>
                    <th className="px-6 py-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/10">
                  {receipts.map((row) => {
                    const meta = getOutcomeMeta(row.outcome);
                    return (
                      <tr key={row.id} className="align-middle hover:bg-bg/35 transition-colors">
                        <td className="px-6 py-4">
                          <p className="font-semibold text-ink">{row.verifierName}</p>
                          <p className="text-[13px] text-muted">{row.purpose}</p>
                        </td>
                        <td className="px-6 py-4 text-ink">
                          {row.disclosedClaimNames.length > 0
                            ? row.disclosedClaimNames.map(claimLabel).join(", ")
                            : "Nothing shared"}
                        </td>
                        <td className="px-6 py-4">
                          <Pill tone={meta.tone} size="sm">
                            {meta.word}
                          </Pill>
                        </td>
                        <td className="px-6 py-4 font-mono text-[12.5px] text-muted num whitespace-nowrap">
                          {formatDateTime(row.createdAt)}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              void removeReceipt(row.id);
                              showToast("Receipt deleted");
                            }}
                            className="inline-flex min-h-[44px] cursor-pointer items-center px-2 text-[13.5px] font-medium text-muted hover:text-bad"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Exact required privacy footer */}
            <p className="flex items-start gap-2 rounded-[10px] bg-card/90 px-4 py-3.5 text-[13px] leading-[19px] text-muted">
              <LockIcon size={15} className="mt-0.5 text-ink/70" />
              <span>
                {synced
                  ? "Encrypted, and synced to your devices. ProofPass cannot read what you shared. Deleting a record deletes it on all your devices, but not what a verifier already received."
                  : "Stored only on this device. ProofPass servers do not keep a list of what you shared. Deleting a record here does not delete what a verifier already received."}
              </span>
            </p>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Delete all receipts"
        description={
          synced
            ? "Delete every sharing receipt on all your devices? This does not delete what a verifier already received."
            : "Delete every local sharing receipt on this device? This does not delete what a verifier already received."
        }
        confirmLabel="Delete all"
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          void clearReceipts();
          setConfirmClearOpen(false);
          showToast(synced ? "All receipts deleted" : "All local receipts deleted");
        }}
      />
    </WalletShell>
  );
}
