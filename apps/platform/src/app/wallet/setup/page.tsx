"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { Banner, Button, Card, Field } from "@/components/ui";
import { BrandMark, DocumentQrIcon } from "@/components/ui/icons";
import { evaluatePassphrase } from "@/lib/passphrase";
import { safeNextPath } from "@/lib/safe-next";
import { readPendingOffer, useWalletStore } from "@/lib/store";
import { hasWebCryptoSubtle } from "@/lib/vault";
import type { PendingOfferSession } from "@/lib/types";
import { cn } from "@/lib/cn";

function WalletSetupInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setupWallet = useWalletStore((s) => s.setupWallet);
  const vaultExists = useWalletStore((s) => s.vaultExists);
  const unlocked = useWalletStore((s) => s.unlocked);
  const hydrate = useWalletStore((s) => s.hydrate);
  const initialized = useWalletStore((s) => s.initialized);

  const [pendingOffer, setPendingOffer] = useState<PendingOfferSession | null>(null);
  const [username, setUsername] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [repeat, setRepeat] = useState("");
  const [seedDemo, setSeedDemo] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [insecureHttpPreview, setInsecureHttpPreview] = useState(false);

  const nextTarget = safeNextPath(searchParams.get("next"), "/wallet");

  useEffect(() => {
    setPendingOffer(readPendingOffer());
    setInsecureHttpPreview(!hasWebCryptoSubtle());
    if (!initialized) void hydrate();
  }, [initialized, hydrate]);

  useEffect(() => {
    if (initialized && unlocked) {
      router.replace(pendingOffer ? "/wallet/offer" : nextTarget);
    } else if (initialized && vaultExists && !unlocked) {
      router.replace(`/wallet/unlock?next=${encodeURIComponent(nextTarget)}`);
    }
  }, [initialized, unlocked, vaultExists, pendingOffer, nextTarget, router]);

  const strength = evaluatePassphrase(passphrase);
  const repeatError =
    repeat.length > 0 && repeat !== passphrase ? "Passphrases do not match." : undefined;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanUsername = username.trim().replace(/^@/, "");
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUsername)) {
      setError("Choose a username (3–32 characters: letters, numbers, . _ -).");
      return;
    }
    if (!strength.valid) {
      setError(strength.error ?? "Choose a stronger passphrase.");
      return;
    }
    if (passphrase !== repeat) {
      setError("Passphrases do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await setupWallet(passphrase, cleanUsername, seedDemo);
      router.replace(pendingOffer ? "/wallet/offer" : nextTarget);
    } catch {
      setError("Could not create your wallet on this browser.");
      setSubmitting(false);
    }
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

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-12 pt-4">
        <Card surface="glass" padded="xl" className="w-full max-w-[440px]">
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
            Holder wallet · This device
          </p>
          {/* Instrument Serif — permitted place 2 of 3 */}
          <h1 className="mt-1.5 font-serif text-[36px] font-normal leading-[40px] tracking-[-0.015em] text-ink md:text-[40px] md:leading-[44px]">
            Create your wallet
          </h1>

          {pendingOffer && (
            <div className="mt-4 rounded-[10px] border border-line/12 bg-card p-3.5 text-[13.5px] leading-[19px] text-ink enter-soft">
              <div className="flex items-start gap-2.5">
                <DocumentQrIcon size={17} className="mt-0.5 text-accent" />
                <p>
                  You&apos;re adding a credential from{" "}
                  <strong className="font-semibold">{pendingOffer.issuerName}</strong>. First,
                  create your wallet.
                </p>
              </div>
            </div>
          )}

          <p className="mt-4 text-[14px] leading-[20px] text-ink/85">
            This passphrase is the only key to your wallet. Nobody can recover it.
          </p>

          {insecureHttpPreview && (
            <Banner tone="warn" title="Local HTTP preview" className="mt-4">
              Your browser disables WebCrypto on plain HTTP LAN addresses. Creating a wallet here uses an unencrypted local mock preview — use HTTPS or <span className="font-mono">localhost</span> for real AES-256-GCM encryption.
            </Banner>
          )}

          <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
            <Field
              label="Username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="alex"
              helper="Shown when you tap your profile icon on this device."
              required
            />

            <div>
              <Field
                label="Passphrase"
                type="password"
                autoComplete="new-password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="correct horse orbit lantern"
                helper="Use at least 12 characters. A short sentence works well."
              />

              {/* 4-segment strength bar matching ./pngs/C-wallet/page-01.png */}
              <div className="mt-3 flex items-center gap-3">
                <div className="grid flex-1 grid-cols-4 gap-1.5" aria-hidden="true">
                  {[1, 2, 3, 4].map((seg) => (
                    <span
                      key={seg}
                      className={cn(
                        "h-[3px] rounded-full transition-colors duration-150",
                        strength.score >= seg
                          ? strength.valid
                            ? "bg-ink"
                            : "bg-warn"
                          : "bg-ink/15",
                      )}
                    />
                  ))}
                </div>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted whitespace-nowrap">
                  Strength · {strength.label}
                </span>
              </div>
            </div>

            <Field
              label="Repeat passphrase"
              type="password"
              autoComplete="new-password"
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
              error={repeatError}
            />

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-[13px] text-ink/85">
              <input
                type="checkbox"
                checked={seedDemo}
                onChange={(e) => setSeedDemo(e.target.checked)}
              />
              <span>Load sample multi-issuer credentials for mock demo</span>
            </label>

            <div className="rounded-[10px] border border-dashed border-ink/25 bg-card/90 p-3.5 text-[13px] leading-[19px] text-ink/90">
              <strong className="font-semibold">No recovery.</strong> If you forget this
              passphrase or lose this device, ask your college, employer or community to issue
              the credential again.
            </div>

            {error && <Banner tone="bad">{error}</Banner>}

            <Button
              type="submit"
              variant="obsidian"
              size="lg"
              fullWidth
              loading={submitting}
            >
              Create wallet
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}

export default function WalletSetupPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <WalletSetupInner />
    </Suspense>
  );
}
