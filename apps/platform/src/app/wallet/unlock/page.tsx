"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { Banner, Button, Card, ConfirmDialog, Field } from "@/components/ui";
import { BrandMark, DocumentQrIcon } from "@/components/ui/icons";
import { safeNextPath } from "@/lib/safe-next";
import { readPendingOffer, useWalletStore } from "@/lib/store";
import type { PendingOfferSession } from "@/lib/types";

function WalletUnlockInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialized = useWalletStore((s) => s.initialized);
  const vaultExists = useWalletStore((s) => s.vaultExists);
  const unlocked = useWalletStore((s) => s.unlocked);
  const storedUsername = useWalletStore((s) => s.username);
  const cooldownUntil = useWalletStore((s) => s.cooldownUntil);
  const hydrate = useWalletStore((s) => s.hydrate);
  const unlock = useWalletStore((s) => s.unlock);
  const resetAll = useWalletStore((s) => s.resetAll);

  const [pendingOffer, setPendingOffer] = useState<PendingOfferSession | null>(null);
  const [username, setUsername] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const nextTarget = safeNextPath(searchParams.get("next"), "/wallet");

  useEffect(() => {
    setPendingOffer(readPendingOffer());
    if (!initialized) void hydrate();
  }, [initialized, hydrate]);

  useEffect(() => {
    if (storedUsername && !username) {
      setUsername(storedUsername);
    }
  }, [storedUsername, username]);

  useEffect(() => {
    if (initialized && !vaultExists) {
      router.replace(`/wallet/setup?next=${encodeURIComponent(nextTarget)}`);
    } else if (initialized && unlocked) {
      router.replace(pendingOffer ? "/wallet/offer" : nextTarget);
    }
  }, [initialized, vaultExists, unlocked, pendingOffer, nextTarget, router]);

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
    const result = await unlock(passphrase, username.trim().replace(/^@/, "") || undefined);
    setLoading(false);
    if (result.ok) {
      setPassphrase("");
      router.replace(pendingOffer ? "/wallet/offer" : nextTarget);
    } else {
      setError(result.error ?? "Incorrect username or passphrase.");
    }
  }

  async function handleReset() {
    await resetAll();
    setResetOpen(false);
    router.replace("/wallet/setup");
  }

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

          {pendingOffer && (
            <div className="mt-4 rounded-[10px] border border-line/12 bg-card p-3.5 text-[13.5px] leading-[19px] text-ink enter-soft">
              <div className="flex items-start gap-2.5">
                <DocumentQrIcon size={17} className="mt-0.5 text-accent" />
                <p>
                  You&apos;re adding a credential from{" "}
                  <strong className="font-semibold">{pendingOffer.issuerName}</strong>. First,
                  unlock your wallet.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleUnlock} className="mt-5 flex flex-col gap-4">
            <Field
              label="Username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="alex"
              disabled={cooldownSeconds > 0}
            />
            <Field
              label="Passphrase"
              type="password"
              autoComplete="current-password"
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
              onClick={() => setResetOpen(true)}
              className="inline-flex min-h-[44px] cursor-pointer items-center font-semibold text-accent hover:underline"
            >
              Reset wallet
            </button>
          </div>
        </Card>
      </main>

      <ConfirmDialog
        open={resetOpen}
        title="Reset wallet"
        description="This deletes your wallet and every credential on this device. This cannot be undone."
        confirmWord="DELETE"
        confirmLabel="Reset wallet"
        onCancel={() => setResetOpen(false)}
        onConfirm={() => void handleReset()}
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
