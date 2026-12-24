"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { checkPassphrase, type PassphraseError } from "@proofpass/core";
import { AuthTabs } from "@/components/AuthTabs";
import { Backdrop } from "@/components/Backdrop";
import { PendingOfferCard, usePendingIssuer } from "@/components/PendingOfferCard";
import { StorageBlocked } from "@/components/StorageBlocked";
import { Banner, Button, Card, Field } from "@/components/ui";
import { BrandMark } from "@/components/ui/icons";
import { evaluatePassphrase } from "@/lib/passphrase";
import { safeNextPath } from "@/lib/safe-next";
import { ApiError } from "@/lib/api-client";
import { isAccountEmail, openAccount } from "@/lib/wallet/inbox";
import { readPendingOffer } from "@/lib/wallet/links";
import { useWalletStore } from "@/lib/wallet/store";
import { cn } from "@/lib/cn";

const PASSPHRASE_ERRORS: Record<PassphraseError, string> = {
  TOO_SHORT: "Use at least 12 characters. A short sentence works well.",
  TOO_LONG: "Use 128 characters or fewer.",
  TOO_COMMON: "That passphrase is too common. Try a short personal sentence.",
  TOO_SIMPLE: "Under 16 characters, include at least 3 of: lowercase, uppercase, number, symbol.",
};

function WalletSetupInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const status = useWalletStore((s) => s.status);
  const init = useWalletStore((s) => s.init);
  const createWallet = useWalletStore((s) => s.create);
  const pendingIssuer = usePendingIssuer();

  const [username, setUsername] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [insecureHttp, setInsecureHttp] = useState(false);

  const nextTarget = safeNextPath(searchParams.get("next"), "/wallet");
  const mode = searchParams.get("mode");
  /** This device has no wallet: only a wallet account of an institution can be opened here. */
  const isLogin = mode === "login";

  useEffect(() => {
    setInsecureHttp(!globalThis.crypto?.subtle);
    void init();
  }, [init]);

  useEffect(() => {
    if (status === "UNLOCKED") {
      router.replace(readPendingOffer() ? "/wallet/offer" : nextTarget);
    } else if (status === "LOCKED") {
      const change = mode === "signup" ? "switch=1&" : "";
      router.replace(`/wallet/unlock?${change}next=${encodeURIComponent(nextTarget)}`);
    }
  }, [status, mode, nextTarget, router]);

  const hasAccount = isAccountEmail(username.trim().replace(/^@/, ""));
  const strength = evaluatePassphrase(passphrase);
  const repeatError =
    repeat.length > 0 && repeat !== passphrase ? "Passphrases do not match." : undefined;

  /** A wallet account: the server knows whether the passphrase is right, so nothing is repeated. */
  async function openWithAccount(email: string) {
    setSubmitting(true);
    try {
      await createWallet(passphrase, email, await openAccount(email, passphrase));
    } catch (e) {
      setError(
        !(e instanceof ApiError)
          ? "Could not create your wallet on this browser."
          : e.code === "BAD_MAILBOX"
            ? "The wallet email or the passphrase is not right."
            : e.message,
      );
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanUsername = username.trim().replace(/^@/, "");
    if (hasAccount) return openWithAccount(cleanUsername.toLowerCase());
    if (isLogin) {
      setError("Enter the wallet email that your institution gave you.");
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUsername)) {
      setError("Choose a username (3–32 characters: letters, numbers, . _ -).");
      return;
    }
    const policy = checkPassphrase(passphrase);
    if (!policy.ok) {
      setError(PASSPHRASE_ERRORS[policy.error]);
      return;
    }
    if (passphrase !== repeat) {
      setError("Passphrases do not match.");
      return;
    }

    setSubmitting(true);
    try {
      // The effect above moves on when the wallet is open.
      await createWallet(passphrase, cleanUsername);
    } catch {
      setError("Could not create your wallet on this browser.");
      setSubmitting(false);
    }
  }

  if (status === "UNAVAILABLE") return <StorageBlocked />;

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
            {isLogin ? "Log in to your wallet" : "Create your wallet"}
          </h1>

          {pendingIssuer && <PendingOfferCard issuerName={pendingIssuer} step={isLogin ? "log in to your wallet" : "create your wallet"} />}

          <p className="mt-4 text-[14px] leading-[20px] text-ink/85">
            {isLogin
              ? "There is no wallet in this browser yet. Log in with the wallet email and passphrase from your institution."
              : "This passphrase is the only key to your wallet. Nobody can recover it."}
          </p>

          <AuthTabs
            active={isLogin ? "login" : "signup"}
            login={`/wallet/unlock?next=${encodeURIComponent(nextTarget)}`}
            signup={`/wallet/setup?mode=signup&next=${encodeURIComponent(nextTarget)}`}
          />

          {insecureHttp && (
            <Banner tone="warn" title="Encryption is not available" className="mt-4">
              Your browser disables encryption on plain HTTP addresses. Open ProofPass over HTTPS or{" "}
              <span className="font-mono">localhost</span> to create a wallet.
            </Banner>
          )}

          <form onSubmit={handleSubmit} autoComplete="off" className="mt-5 flex flex-col gap-4">
            <Field
              label={isLogin ? "Wallet email" : "Username"}
              type="text"
autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={isLogin ? "student@college.example" : "alex"}
              helper={
                isLogin
                  ? undefined
                  : "Shown only on this device. If your college gave you a wallet email, enter it here."
              }
              required
            />

            <div>
              <Field
                label="Passphrase"
                type="password"
                autoComplete={isLogin ? "off" : "new-password"}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder={isLogin ? undefined : "correct horse orbit lantern"}
                helper={isLogin ? undefined : "Use at least 12 characters. A short sentence works well."}
              />

              {/* 4-segment strength bar matching ./pngs/C-wallet/page-01.png */}
              {!isLogin && (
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
              )}
            </div>

            {!hasAccount && !isLogin && (
              <Field
                label="Repeat passphrase"
                type="password"
                autoComplete="new-password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                error={repeatError}
              />
            )}

            <div className="rounded-[10px] border border-dashed border-ink/25 bg-card/90 p-3.5 text-[13px] leading-[19px] text-ink/90">
              {isLogin ? (
                <>
                  <strong className="font-semibold">Made your own wallet?</strong> It exists only in
                  the browser where you created it. Open ProofPass there, or sign up for a new one.
                </>
              ) : (
                <>
                  <strong className="font-semibold">No recovery.</strong> If you forget this
                  passphrase or lose this device, ask your college, employer or community to issue
                  the credential again.
                </>
              )}
            </div>

            {error && <Banner tone="bad">{error}</Banner>}

            <Button
              type="submit"
              variant="obsidian"
              size="lg"
              fullWidth
              loading={submitting}
              disabled={insecureHttp}
            >
              {isLogin ? "Log in" : "Create wallet"}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}

/** "Log in" and "Sign up" are the same page: each tab starts with empty fields. */
function WalletSetupByMode() {
  return <WalletSetupInner key={useSearchParams().get("mode") ?? "signup"} />;
}

export default function WalletSetupPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <WalletSetupByMode />
    </Suspense>
  );
}
