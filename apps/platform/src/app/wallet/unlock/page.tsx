"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AuthTabs } from "@/components/AuthTabs";
import { Backdrop } from "@/components/Backdrop";
import { PendingOfferCard, usePendingIssuer } from "@/components/PendingOfferCard";
import { StorageBlocked } from "@/components/StorageBlocked";
import { Banner, Button, Card, ConfirmDialog, Field } from "@/components/ui";
import { BrandMark } from "@/components/ui/icons";
import { isWalletSyncEnabled } from "@/lib/features";
import { safeNextPath } from "@/lib/safe-next";
import { readPendingOffer } from "@/lib/wallet/links";
import { useWalletStore } from "@/lib/wallet/store";
import { findWallet } from "@/lib/wallet/vault";

function WalletUnlockInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const status = useWalletStore((s) => s.status);
  const cooldownUntil = useWalletStore((s) => s.cooldownUntil);
  const init = useWalletStore((s) => s.init);
  const unlock = useWalletStore((s) => s.unlock);
  const accountId = useWalletStore((s) => s.accountId);
  const account = useWalletStore((s) => s.username);
  const lockReason = useWalletStore((s) => s.lockReason);
  const signOut = useWalletStore((s) => s.signOut);
  const reset = useWalletStore((s) => s.reset);
  const pendingIssuer = usePendingIssuer();

  const [username, setUsername] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  /** The server has everything, so removing the wallet here loses nothing. */
  const [isSafe, setIsSafe] = useState(false);
  /** After the last wallet was deleted for good there is nothing to log in to. */
  const formWhenEmpty = useRef<"login" | "signup">("login");
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const nextTarget = safeNextPath(searchParams.get("next"), "/wallet");

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    // No account is chosen: the login form takes any.
    if (status === "NO_VAULT" || (status === "LOCKED" && !accountId)) {
      const mode = status === "NO_VAULT" ? formWhenEmpty.current : "login";
      router.replace(`/wallet/setup?mode=${mode}&next=${encodeURIComponent(nextTarget)}`);
    } else if (status === "UNLOCKED") {
      router.replace(readPendingOffer() ? "/wallet/offer" : nextTarget);
    }
  }, [status, accountId, nextTarget, router]);

  useEffect(() => {
    if (!cooldownUntil) {
      setCooldownSeconds(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSeconds(rem);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!passphrase) {
      setError("Enter your passphrase.");
      return;
    }
    setError(null);
    setLoading(true);
    const result = await unlock(passphrase, username.trim().replace(/^@/, ""));
    setLoading(false);
    // The effect above moves on when the wallet is open.
    if (result.ok) setPassphrase("");
    else setError(result.error);
  }

  /** Deletes nothing: the wallet stays here, and its owner can log in again. */
  function handleOther() {
    void signOut().catch(() => undefined);
    router.replace(`/wallet/setup?mode=login&next=${encodeURIComponent(nextTarget)}`);
  }
  async function askToRemove() {
    const wallet = account ? await findWallet(account).catch(() => null) : null;
    setIsSafe(isWalletSyncEnabled() && wallet !== null && wallet.synced && !wallet.dirty);
    setRemoveOpen(true);
  }
  async function handleRemove() {
    formWhenEmpty.current = isSafe ? "login" : "signup";
    // The effect above moves on when the wallet is gone.
    await reset();
    setRemoveOpen(false);
  }

  if (status === "UNAVAILABLE") return <StorageBlocked />;
  // A reloaded tab may open by itself (DV-81), so the form waits until that is known.
  if (status === "LOADING") return <div className="min-h-dvh bg-bg" />;

  return (
    <div className="relative min-h-dvh flex flex-col text-ink">
      <Backdrop variant="ambient" position="fixed" />

      <header className="relative z-20 mx-auto flex h-[76px] w-full max-w-[1440px] items-center justify-between px-5 md:px-10">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-2 text-[13px] font-bold uppercase tracking-[0.12em] text-ink"
        >
          <BrandMark size={19} />
          <span>ProofPass</span>
        </Link>
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1 text-[13.5px] font-medium text-ink hover:text-accent"
        >
          <span aria-hidden="true">&lsaquo;</span>
          <span>Home</span>
        </Link>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-16 pt-4">
        <Card surface="glass" padded="xl" className="w-full max-w-[440px]">
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
            Holder wallet · Locked
          </p>
          {/* Instrument Serif — permitted place 3 of 3 */}
          <h1 className="mt-1.5 font-serif text-[36px] font-normal leading-[40px] tracking-[-0.015em] text-ink md:text-[40px] md:leading-[44px]">
            Unlock your wallet
          </h1>

          {pendingIssuer && <PendingOfferCard issuerName={pendingIssuer} step="unlock your wallet" />}

          <AuthTabs
            active="login"
            login={`/wallet/unlock?next=${encodeURIComponent(nextTarget)}`}
            signup={`/wallet/setup?mode=signup&next=${encodeURIComponent(nextTarget)}`}
          />

          {lockReason === "PASSPHRASE_CHANGED" && (
            <Banner tone="warn" className="mt-4">
              Your passphrase was changed on another device. Enter the new one.
            </Banner>
          )}

          <form onSubmit={handleUnlock} autoComplete="off" className="mt-5 flex flex-col gap-4">
            <Field
              label="Username"
              type="text"
autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="alex"
              disabled={cooldownSeconds > 0}
            />
            <Field
              label="Passphrase"
              type="password"
              autoComplete="off"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              disabled={cooldownSeconds > 0}
            />

            {error && (
              <Banner tone={cooldownSeconds > 0 ? "warn" : "bad"}>
                {cooldownSeconds > 0
                  ? `Too many wrong attempts. Try again in ${cooldownSeconds} s.`
                  : error}
              </Banner>
            )}

            <Button
              type="submit"
              variant="obsidian"
              size="lg"
              fullWidth
              loading={loading}
              disabled={cooldownSeconds > 0}
            >
              {cooldownSeconds > 0 ? `Wait ${cooldownSeconds}s` : "Unlock"}
            </Button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-4 text-[13px]">
            <span className="text-muted">Forgot it? Nobody can recover it.</span>
            <button
              type="button"
              onClick={handleOther}
              className="inline-flex min-h-[44px] cursor-pointer items-center font-semibold text-accent hover:underline"
            >
              Use another account
            </button>
            <button
              type="button"
              onClick={() => void askToRemove()}
              className="inline-flex min-h-[44px] cursor-pointer items-center font-semibold text-accent hover:underline"
            >
              Remove this wallet from this browser
            </button>
          </div>
        </Card>
      </main>

      <ConfirmDialog
        open={removeOpen}
        title="Remove this wallet from this browser"
        description={
          isSafe
            ? "You can log in again at any time."
            : "This wallet and every credential in it are deleted from this device. This cannot be undone."
        }
        confirmWord={isSafe ? undefined : "DELETE"}
        confirmLabel="Remove wallet"
        onCancel={() => setRemoveOpen(false)}
        onConfirm={() => void handleRemove()}
      />
    </div>
  );
}

export default function WalletUnlockPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <WalletUnlockInner />
    </Suspense>
  );
}
