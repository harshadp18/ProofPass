"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { WalletShell } from "@/components/WalletShell";
import { ChangePassphrase, SyncNotice } from "@/components/WalletSync";
import { Banner, Button, Card, ConfirmDialog, Field, LinkButton } from "@/components/ui";
import { LockIcon, SettingsIcon } from "@/components/ui/icons";
import { useCredentials, useWalletStore } from "@/lib/wallet/store";
import { useIsSynced } from "@/lib/wallet/sync";
import { findWallet } from "@/lib/wallet/vault";

export default function WalletSettingsPage() {
  const router = useRouter();
  const credentials = useCredentials();
  const receipts = useWalletStore((s) => s.receipts);
  const mailboxes = useWalletStore((s) => s.vault?.mailboxes) ?? {};
  const synced = useIsSynced();
  const username = useWalletStore((s) => s.username);
  const persisted = useWalletStore((s) => s.persisted);
  const lock = useWalletStore((s) => s.lock);
  const reset = useWalletStore((s) => s.reset);
  const deleteEverywhere = useWalletStore((s) => s.deleteEverywhere);

  const [resetOpen, setResetOpen] = useState(false);
  /** The server has everything, so removing the wallet here loses nothing. */
  const [isSafe, setIsSafe] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  function handleLock() {
    lock();
    router.replace("/wallet/unlock");
  }

  async function askToRemove() {
    const wallet = username ? await findWallet(username).catch(() => null) : null;
    setIsSafe(wallet !== null && wallet.synced && !wallet.dirty);
    setResetOpen(true);
  }

  function closeDelete() {
    setDeleteOpen(false);
    setPassphrase("");
    setError(null);
  }

  async function handleDeleteEverywhere() {
    setError(null);
    setDeleting(true);
    const result = await deleteEverywhere(passphrase).catch(() => ({
      ok: false as const,
      error: "The wallet could not be deleted.",
    }));
    setDeleting(false);
    if (!result.ok) return setError(result.error);
    closeDelete();
    router.replace("/wallet/setup");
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
            {synced ? (
              <>
                <Button variant="danger" onClick={() => void askToRemove()}>
                  Remove from this device
                </Button>
                <Button variant="danger" onClick={() => setDeleteOpen(true)}>
                  Delete wallet everywhere
                </Button>
              </>
            ) : (
              <Button variant="danger" onClick={() => setResetOpen(true)}>
                Reset wallet
              </Button>
            )}
            <LinkButton href="/offline" variant="ghost">
              Preview offline fallback
            </LinkButton>
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={resetOpen}
        title={synced ? "Remove from this device" : "Reset wallet"}
        description={
          !synced
            ? "This deletes your wallet and every credential on this device. This cannot be undone."
            : isSafe
              ? "This removes the wallet from this browser only. The encrypted copy on the server stays, and so does the wallet on your other devices. You can log in again at any time."
              : "The server does not have your latest changes yet. They are deleted together with the wallet in this browser. This cannot be undone. The older encrypted copy on the server stays."
        }
        confirmWord={synced && isSafe ? undefined : "DELETE"}
        confirmLabel={synced ? "Remove wallet" : "Reset wallet"}
        onCancel={() => setResetOpen(false)}
        onConfirm={() => void handleReset()}
      />
      <ConfirmDialog
        open={deleteOpen}
        title="Delete wallet everywhere"
        description="This deletes the encrypted copy on the server and the wallet in this browser, with every credential. Nobody can log in to it again. A copy on another device can no longer sync, and stays there until you remove it. This cannot be undone."
        confirmWord="DELETE"
        confirmLabel="Delete everywhere"
        loading={deleting}
        onCancel={() => !deleting && closeDelete()}
        onConfirm={() => void handleDeleteEverywhere()}
        extraFields={
          <>
            <Field
              label="Passphrase"
              type="password"
              autoComplete="off"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
            />
            {error && <Banner tone="bad">{error}</Banner>}
          </>
        }
      />
    </WalletShell>
  );
}
