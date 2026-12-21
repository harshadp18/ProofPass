"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useWalletStore } from "@/lib/store";
import { Backdrop } from "./Backdrop";
import { Toast } from "./ui";
import {
  ActivityIcon,
  BrandMark,
  LockIcon,
  ScanIcon,
  SettingsIcon,
  UserIcon,
  WalletIcon,
} from "./ui/icons";

export interface WalletShellProps {
  children: ReactNode;
  focused?: boolean;
  backHref?: string;
  titlePill?: string;
  requireUnlock?: boolean;
  maxWidth?: "lg" | "3xl" | "4xl" | "5xl";
}

function AccountMenu({
  username,
  onLock,
}: {
  username: string | null;
  onLock: () => void;
}) {
  return (
    <details className="relative">
      <summary
        aria-label="Account menu"
        className="inline-flex h-[44px] w-[44px] shrink-0 cursor-pointer list-none items-center justify-center rounded-full border border-line/15 bg-card/90 text-ink shadow-[0_2px_10px_rgb(26_26_26/0.05)] transition-colors hover:bg-card [&::-webkit-details-marker]:hidden"
      >
        <UserIcon size={17} />
      </summary>
      <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-56 rounded-[14px] border border-line/12 bg-card p-2 shadow-[0_14px_36px_rgb(26_26_26/0.14)] enter-soft">
        <div className="flex items-center gap-2.5 border-b border-line/10 px-3 py-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line/12 bg-bg">
            <UserIcon size={15} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold text-ink">
              {username ? `@${username}` : "Holder"}
            </p>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-ok">
              Unlocked
            </p>
          </div>
        </div>
        <div className="mt-1 flex flex-col">
          <Link
            href="/wallet/settings"
            className="flex min-h-[44px] items-center gap-2 rounded-[8px] px-3 text-[13.5px] font-medium text-ink hover:bg-bg"
          >
            <SettingsIcon size={15} className="text-muted" />
            <span>Settings</span>
          </Link>
          <button
            type="button"
            onClick={onLock}
            className="flex min-h-[44px] w-full cursor-pointer items-center gap-2 rounded-[8px] px-3 text-left text-[13.5px] font-medium text-ink hover:bg-bg"
          >
            <LockIcon size={15} className="text-muted" />
            <span>Lock wallet</span>
          </button>
        </div>
      </div>
    </details>
  );
}

/**
 * Shell B — Holder Wallet.
 * - Ambient Backdrop behind every wallet route (data stays on solid bg-card).
 * - Phone (< md): sticky frosted top bar (Settings gear + /icons/user.png account menu)
 *   + fixed 3-item obsidian floating bottom island dock matching ./pngs/C-wallet/page-06.png:
 *   Wallet | [Scan] | Activity (badge). Hidden on focused flows.
 * - Tablet/Laptop (md+): sticky frosted light glass top nav (no bottom dock on md+).
 */
export function WalletShell({
  children,
  focused = false,
  backHref = "/wallet",
  titlePill,
  requireUnlock = true,
  maxWidth = "4xl",
}: WalletShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const initialized = useWalletStore((s) => s.initialized);
  const vaultExists = useWalletStore((s) => s.vaultExists);
  const unlocked = useWalletStore((s) => s.unlocked);
  const username = useWalletStore((s) => s.username);
  const inboxCount = useWalletStore((s) => s.inboxCount);
  const toastMessage = useWalletStore((s) => s.toastMessage);
  const hydrate = useWalletStore((s) => s.hydrate);
  const lock = useWalletStore((s) => s.lock);
  const touchActivity = useWalletStore((s) => s.touchActivity);
  const setHiddenState = useWalletStore((s) => s.setHiddenState);
  const checkAutoLock = useWalletStore((s) => s.checkAutoLock);
  const showToast = useWalletStore((s) => s.showToast);

  useEffect(() => {
    if (!initialized) {
      void hydrate();
    }
  }, [initialized, hydrate]);

  useEffect(() => {
    if (!requireUnlock || !initialized) return;
    if (!vaultExists) {
      const next = encodeURIComponent(pathname || "/wallet");
      router.replace(`/wallet/setup?next=${next}`);
    } else if (!unlocked) {
      const next = encodeURIComponent(pathname || "/wallet");
      router.replace(`/wallet/unlock?next=${next}`);
    }
  }, [requireUnlock, initialized, vaultExists, unlocked, pathname, router]);

  useEffect(() => {
    if (!unlocked) return;
    const onActivity = () => touchActivity();
    const onVisibility = () => setHiddenState(document.hidden);
    const interval = window.setInterval(() => {
      if (checkAutoLock()) {
        router.replace(`/wallet/unlock?next=${encodeURIComponent(pathname || "/wallet")}`);
      }
    }, 15_000);

    window.addEventListener("pointerdown", onActivity, { passive: true });
    window.addEventListener("keydown", onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [unlocked, touchActivity, setHiddenState, checkAutoLock, router, pathname]);

  const isWallet = pathname === "/wallet";
  const isActivity = pathname.startsWith("/wallet/activity");

  function handleLock() {
    lock();
    router.replace("/wallet/unlock");
  }

  return (
    <div className="relative min-h-dvh text-ink">
      <Backdrop variant="ambient" position="fixed" />

      {!focused ? (
        <>
          {/* Desktop/Tablet frosted light glass top nav (md+) */}
          <header className="sticky top-0 z-30 hidden h-16 border-b border-white/70 glass-nav md:block">
            <div className="mx-auto flex h-full max-w-5xl items-center justify-between gap-3 px-4 lg:px-6">
              <Link
                href="/"
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 font-display text-[15px] lg:text-[16px] font-bold tracking-[-0.01em] text-ink whitespace-nowrap"
              >
                <BrandMark size={19} />
                <span className="hidden lg:inline">ProofPass Wallet</span>
                <span className="lg:hidden">ProofPass</span>
              </Link>

              <nav aria-label="Wallet" className="flex h-full items-center gap-0.5 lg:gap-1">
                <Link
                  href="/wallet"
                  aria-current={isWallet ? "page" : undefined}
                  className={cn(
                    "inline-flex h-full items-center gap-1.5 border-b-2 px-2.5 lg:px-3.5 text-[14px] font-medium whitespace-nowrap transition-colors",
                    isWallet
                      ? "border-accent text-ink"
                      : "border-transparent text-muted hover:text-ink",
                  )}
                >
                  <WalletIcon size={16} />
                  <span>Wallet</span>
                </Link>
                <Link
                  href="/wallet/activity"
                  aria-current={isActivity ? "page" : undefined}
                  className={cn(
                    "inline-flex h-full items-center gap-1.5 border-b-2 px-3 lg:px-4 text-[14px] font-medium whitespace-nowrap transition-colors",
                    isActivity
                      ? "border-accent text-ink"
                      : "border-transparent text-muted hover:text-ink",
                  )}
                >
                  <ActivityIcon size={16} />
                  <span>Activity</span>
                  {inboxCount > 0 && (
                    <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-white num">
                      {inboxCount}
                    </span>
                  )}
                </Link>
              </nav>

              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href="/wallet/scan"
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 lg:px-4 text-[13.5px] font-semibold text-white whitespace-nowrap transition-all duration-150 hover:brightness-95 active:scale-[0.98]"
                >
                  <ScanIcon size={16} />
                  <span>Scan or paste</span>
                </Link>
                <AccountMenu username={username} onLock={handleLock} />
              </div>
            </div>
          </header>

          {/* Phone sticky frosted top bar (< md) */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/70 glass-nav px-4 md:hidden">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-2 text-[13px] font-bold uppercase tracking-[0.1em] text-ink"
            >
              <BrandMark size={18} />
              <span>ProofPass</span>
            </Link>
            <div className="flex items-center gap-1.5">
              <AccountMenu username={username} onLock={handleLock} />
            </div>
          </header>
        </>
      ) : (
        /* Focused flow minimal header (frosted strip prevents text bleeding underneath on scroll) */
        <header className="sticky top-0 z-30 border-b border-white/60 glass-nav">
          <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 md:px-6">
            <Link
              href={backHref}
              aria-label="Back"
              className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border border-white/80 bg-card/88 text-ink shadow-[0_4px_16px_rgb(26_26_26/0.07)] backdrop-blur-[16px] transition-all hover:bg-card active:scale-[0.96]"
            >
              <svg
                width={18}
                height={18}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </Link>

            {titlePill && (
              <span className="truncate rounded-full border border-white/80 bg-card/85 px-4 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink shadow-[0_4px_16px_rgb(26_26_26/0.06)] backdrop-blur-[16px]">
                {titlePill}
              </span>
            )}

            <AccountMenu username={username} onLock={handleLock} />
          </div>
        </header>
      )}

      {/* Main content */}
      <main
        className={cn(
          "relative z-10 mx-auto w-full px-4 md:px-6",
          focused ? "pb-14 pt-2" : "pb-28 pt-6 md:pb-14 md:pt-8",
          maxWidth === "lg"
            ? "max-w-[520px]"
            : maxWidth === "3xl"
              ? "max-w-3xl"
              : maxWidth === "5xl"
                ? "max-w-5xl"
                : "max-w-4xl",
        )}
      >
        {requireUnlock && (!initialized || !unlocked) ? (
          <div className="mx-auto mt-16 flex max-w-xs flex-col items-center gap-3 rounded-[16px] glass p-8 text-center">
            <span className="inline-block h-6 w-6 rounded-full border-2 border-ink/20 border-t-accent spin-soft" />
            <p className="text-[14px] text-muted">Checking wallet status…</p>
          </div>
        ) : (
          children
        )}
      </main>

      {/* Phone fixed 3-item obsidian floating bottom island dock (< md, matching ./pngs/C-wallet/page-06.png) */}
      {!focused && (
        <nav
          aria-label="Wallet navigation"
          className="fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 pb-[env(safe-area-inset-bottom)] md:hidden pointer-events-none"
        >
          <div className="pointer-events-auto grid h-[64px] w-full max-w-[296px] grid-cols-[1fr_76px_1fr] items-center rounded-full bg-ink/94 px-2 text-white shadow-[0_14px_38px_rgb(26_26_26/0.30)] backdrop-blur-[20px]">
            <Link
              href="/wallet"
              aria-current={isWallet ? "page" : undefined}
              className={cn(
                "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors",
                isWallet ? "bg-white/14 text-white" : "text-white/70 hover:text-white",
              )}
            >
              <WalletIcon size={18} />
              <span>Wallet</span>
            </Link>

            <div className="flex items-center justify-center">
              <Link
                href="/wallet/scan"
                aria-label="Scan QR code or upload photo"
                className="inline-flex h-[60px] w-[60px] -mt-5 items-center justify-center rounded-full bg-accent text-white ring-4 ring-ink shadow-[0_6px_22px_rgb(47_91_234/0.45)] transition-transform duration-150 active:scale-[0.95]"
              >
                <ScanIcon size={24} />
              </Link>
            </div>

            <Link
              href="/wallet/activity"
              aria-current={isActivity ? "page" : undefined}
              className={cn(
                "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors",
                isActivity ? "bg-white/14 text-white" : "text-white/70 hover:text-white",
              )}
            >
              <span className="relative">
                <ActivityIcon size={18} />
                {inboxCount > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-accent px-1 py-[1px] font-mono text-[9.5px] font-bold leading-none text-white num">
                    {inboxCount > 9 ? "9+" : inboxCount}
                  </span>
                )}
              </span>
              <span>Activity</span>
            </Link>
          </div>
        </nav>
      )}

      <Toast message={toastMessage} onDismiss={() => showToast(null)} />
    </div>
  );
}
