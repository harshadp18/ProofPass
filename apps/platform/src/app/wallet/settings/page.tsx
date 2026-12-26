"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { WalletShell } from "@/components/WalletShell";
import { ChangePassphrase, SyncNotice } from "@/components/WalletSync";
import { Banner, Button, Card, ConfirmDialog, LinkButton } from "@/components/ui";
import { LockIcon, SettingsIcon } from "@/components/ui/icons";
import { useCredentials, useWalletStore } from "@/lib/wallet/store";
import { useSyncStore } from "@/lib/wallet/sync";

export default function WalletSettingsPage() {
  const router = useRouter();
  const credentials = useCredentials();
  const receipts = useWalletStore((s) => s.receipts);
  const mailboxes = useWalletStore((s) => s.vault?.mailboxes) ?? {};
  const synced = useSyncStore((s) => s.state !== "OFF");
  const persisted = useWalletStore((s) => s.persisted);
  const lock = useWalletStore((s) => s.lock);
  const reset = useWalletStore((s) => s.reset);

  const [resetOpen, setResetOpen] = useState(false);

  function handleLock() {
    lock();
    router.replace("/wallet/unlock");
  }

  async function handleReset() {
    await reset();
    setResetOpen(false);
    router.replace("/wallet/setup");
  }

  return (
    <WalletShell maxWidth="3xl">
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <SettingsIcon size={24} className="text-ink" />
          <h1 className="font-display text-[26px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
            Settings
          </h1>
        </div>

        <Card surface="solid" padded="lg" className="flex flex-col gap-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              This device
            </p>
            <h2 className="mt-1 font-display text-[17px] font-semibold text-ink">
              {synced ? "End-to-end encrypted vault" : "Browser-local encrypted vault"}
            </h2>
            <p className="mt-1 text-[14px] leading-[21px] text-muted">
              {synced
                ? "Your credentials are encrypted in this browser using AES-256-GCM. The key is protected by your passphrase (PBKDF2-SHA-256, 1,000,000 rounds). ProofPass stores an encrypted copy that it cannot read. Nobody can recover a forgotten passphrase."
                : "Your credentials are encrypted in this browser's IndexedDB using AES-256-GCM and a PBKDF2-SHA-256 (600,000 rounds) key derived from your passphrase. ProofPass servers never hold your passphrase or credentials."}
            </p>
          </div>

          <dl className="grid grid-cols-1 gap-3 border-t border-line/10 pt-4 sm:grid-cols-3">
            <div className="rounded-[10px] border border-line/10 bg-bg px-4 py-3">
              <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                Stored credentials
              </dt>
              <dd className="mt-1 font-mono text-[20px] font-semibold text-ink num">
                {credentials.length}
              </dd>
            </div>
            <div className="rounded-[10px] border border-line/10 bg-bg px-4 py-3">
              <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                Linked issuers
              </dt>
              <dd className="mt-1 font-mono text-[20px] font-semibold text-ink num">
                {Object.keys(mailboxes).length}
              </dd>
            </div>
            <div className="rounded-[10px] border border-line/10 bg-bg px-4 py-3">
              <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                Local receipts
              </dt>
              <dd className="mt-1 font-mono text-[20px] font-semibold text-ink num">
                {receipts.length}
              </dd>
            </div>
          </dl>

          <SyncNotice detailed />
          <Banner tone="info" animate={false}>
            Locks after 5 minutes without activity, also in a hidden tab. Reloading the page does not lock it; closing the tab does.
          </Banner>
          {persisted === false && (
            <Banner tone="warn" animate={false}>
              Your browser may clear wallet data. Install the app to keep it.
            </Banner>
          )}
        </Card>

        <ChangePassphrase />

        <Card surface="solid" padded="lg" className="flex flex-col gap-3">
          <h2 className="font-display text-[17px] font-semibold text-ink">
            Security controls
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<LockIcon size={16} />} onClick={handleLock}>
              Lock now
            </Button>
            <Button variant="danger" onClick={() => setResetOpen(true)}>
              Reset wallet
            </Button>
            <LinkButton href="/offline" variant="ghost">
              Preview offline fallback
            </LinkButton>
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={resetOpen}
        title="Reset wallet"
        description="This deletes your wallet and every credential on this device. This cannot be undone."
        confirmWord="DELETE"
        confirmLabel="Reset wallet"
        onCancel={() => setResetOpen(false)}
        onConfirm={() => void handleReset()}
      />
    </WalletShell>
  );
}
