"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { checkPassphrase } from "@proofpass/core";
import { Banner, Button, Card, ConfirmDialog, Field, type BannerTone } from "@/components/ui";
import { isWalletSyncEnabled } from "@/lib/features";
import { PASSPHRASE_ERRORS } from "@/lib/passphrase";
import { isAccountEmail } from "@/lib/wallet/inbox";
import { useWalletStore } from "@/lib/wallet/store";
import { useSyncStore, type SyncState } from "@/lib/wallet/sync";

/** What needs the attention of the person. "Synced" and "waiting" are for the settings page only. */
const PROBLEMS: Partial<Record<SyncState, { tone: BannerTone; text: string }>> = {
  PAUSED: { tone: "warn", text: "Sync paused. Lock and unlock to sync again." },
  TOO_LARGE: {
    tone: "warn",
    text: "This wallet is too large to sync. New changes stay only on this device.",
  },
  ROLLED_BACK: {
    tone: "bad",
    text: "The server sent an older copy of your wallet. Nothing on this device was changed.",
  },
  UNREADABLE: {
    tone: "bad",
    text: "The copy on the server could not be read. Nothing on this device was changed.",
  },
};
const PROGRESS: Partial<Record<SyncState, { tone: BannerTone; text: string }>> = {
  SYNCED: { tone: "ok", text: "Synced." },
  WAITING: { tone: "info", text: "Saved on this device. Waiting to sync." },
};

/** Says whether the open wallet has its encrypted copy on the server, and offers one (DV-80). */
export function SyncNotice({ detailed = false }: { detailed?: boolean }) {
  const username = useWalletStore((s) => s.username);
  const state = useSyncStore((s) => s.state);
  const almostFull = useSyncStore((s) => s.almostFull);
  const [open, setOpen] = useState(false);

  if (!isWalletSyncEnabled() || !username) return null;
  if (isAccountEmail(username))
    return <Banner animate={false}>This demo wallet stays on this device.</Banner>;
  if (state === "OFF")
    return (
      <>
        <Banner
          animate={false}
          action={
            <Button variant="secondary" onClick={() => setOpen(true)}>
              Turn on sync
            </Button>
          }
        >
          Turn on sync to use this wallet on your other devices.
        </Banner>
        {open && <TurnOnSync username={username} onClose={() => setOpen(false)} />}
      </>
    );
  const notice = PROBLEMS[state] ?? (detailed ? PROGRESS[state] : undefined);
  return (
    <>
      {notice && (
        <Banner tone={notice.tone} animate={false}>
          {notice.text}
        </Banner>
      )}
      {almostFull && state !== "TOO_LARGE" && (
        <Banner tone="warn" animate={false}>
          This wallet is almost full. Remove credentials that you no longer need.
        </Banner>
      )}
    </>
  );
}

function TurnOnSync({ username, onClose }: { username: string; onClose: () => void }) {
  const turnOnSync = useWalletStore((s) => s.turnOnSync);
  const [name, setName] = useState(username);
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleConfirm() {
    setError(null);
    setBusy(true);
    const result = await turnOnSync(name, passphrase).catch(() => ({
      ok: false as const,
      error: "Sync could not be turned on. Nothing was changed on this device.",
    }));
    setBusy(false);
    if (result.ok) onClose();
    else setError(result.error);
  }

  return (
    <ConfirmDialog
      open
      eyebrow="Sync"
      title="Turn on sync"
      description="ProofPass stores an encrypted copy that it cannot read. Nobody can recover a forgotten passphrase."
      confirmLabel="Turn on sync"
      variant="primary"
      loading={busy}
      onCancel={() => !busy && onClose()}
      onConfirm={() => void handleConfirm()}
      extraFields={
        <>
          <Field
            label="Username"
            type="text"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={name}
            onChange={(e) => setName(e.target.value)}
            helper="You log in with it on every device."
          />
          <Field
            label="Passphrase"
            type="password"
            autoComplete="off"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            helper="The passphrase of this wallet."
          />
          {error && <Banner tone="bad">{error}</Banner>}
        </>
      }
    />
  );
}

const CHANGED: { tone: BannerTone; text: ReactNode } = {
  tone: "ok",
  text: "Passphrase changed. Your other devices ask for the new one.",
};
const UNKNOWN: { tone: BannerTone; text: ReactNode } = {
  tone: "warn",
  text: "The connection dropped, so we can't tell whether your passphrase was changed. Your wallet stays open. At the next login, try the new passphrase first, then the old one.",
};

/** For a synced wallet: a wallet that is only on this device has no account to change. */
export function ChangePassphrase() {
  const changePassphrase = useWalletStore((s) => s.changePassphrase);
  const synced = useSyncStore((s) => s.state !== "OFF");
  const [present, setPresent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [result, setResult] = useState<{ tone: BannerTone; text: ReactNode } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isWalletSyncEnabled() || !synced) return null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const bad = (text: string) => setResult({ tone: "bad", text });
    setResult(null);
    if (!present) return bad("Enter your current passphrase.");
    const check = checkPassphrase(next);
    if (!check.ok) return bad(PASSPHRASE_ERRORS[check.error]);
    if (next !== repeat) return bad("Passphrases do not match.");
    if (next === present) return bad("The new passphrase is the same as the current one.");
    setBusy(true);
    const answer = await changePassphrase(present, next).catch(() => ({
      ok: false as const,
      error: "The passphrase could not be changed.",
    }));
    setBusy(false);
    if (!answer.ok) return bad(answer.error);
    setPresent("");
    setNext("");
    setRepeat("");
    setResult(answer.known ? CHANGED : UNKNOWN);
  }

  return (
    <Card surface="solid" padded="lg" className="flex flex-col gap-3">
      <h2 className="font-display text-[17px] font-semibold text-ink">Change passphrase</h2>
      <form onSubmit={handleSubmit} autoComplete="off" className="flex flex-col gap-4">
        <Field
          label="Current passphrase"
          type="password"
          autoComplete="off"
          value={present}
          onChange={(e) => setPresent(e.target.value)}
        />
        <Field
          label="New passphrase"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          helper="Use at least 12 characters. A short sentence works well."
        />
        <Field
          label="Repeat new passphrase"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
        />
        {result && <Banner tone={result.tone}>{result.text}</Banner>}
        <div>
          <Button type="submit" variant="secondary" loading={busy}>
            Change passphrase
          </Button>
        </div>
      </form>
    </Card>
  );
}
