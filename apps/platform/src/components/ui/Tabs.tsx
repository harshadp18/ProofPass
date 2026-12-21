"use client";

import Link from "next/link";
import { cn } from "@/lib/cn";
import { ActivityIcon, LockIcon, ScanIcon, SettingsIcon, WalletIcon } from "./icons";

export interface WalletTabsProps {
  activePath: string;
  inboxCount?: number;
  onLock?: () => void;
  className?: string;
}

/**
 * Mobile-only fixed bottom navigation bar for Shell B (Holder Wallet).
 * Hidden on md+ and omitted on focused flows (/wallet/setup, /unlock, /offer, /paper, /r/*, /credentials/*).
 * Symmetric 5-slot layout keeps the raised 56px cobalt Scan button dead-centre:
 * Wallet | Activity (badge) | [Scan] | Settings | Lock.
 */
export function Tabs({ activePath, inboxCount = 0, onLock, className }: WalletTabsProps) {
  const isWallet = activePath === "/wallet";
  const isActivity = activePath.startsWith("/wallet/activity");
  const isSettings = activePath.startsWith("/wallet/settings");

  return (
    <nav
      aria-label="Wallet navigation"
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t border-line/12 glass-nav md:hidden",
        "pb-[env(safe-area-inset-bottom)]",
        className,
      )}
    >
      <div className="mx-auto grid h-[68px] max-w-md grid-cols-[1fr_1fr_72px_1fr_1fr] items-center px-1">
        <Link
          href="/wallet"
          aria-current={isWallet ? "page" : undefined}
          className={cn(
            "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-medium transition-colors duration-150",
            isWallet ? "text-accent" : "text-muted hover:text-ink",
          )}
        >
          <WalletIcon size={20} />
          <span>Wallet</span>
        </Link>

        <Link
          href="/wallet/activity"
          aria-current={isActivity ? "page" : undefined}
          className={cn(
            "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-medium transition-colors duration-150",
            isActivity ? "text-accent" : "text-muted hover:text-ink",
          )}
        >
          <span className="relative">
            <ActivityIcon size={20} />
            {inboxCount > 0 && (
              <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-accent px-1 py-0.5 font-mono text-[10px] font-semibold leading-none text-white num">
                {inboxCount > 99 ? "99+" : inboxCount}
              </span>
            )}
          </span>
          <span>Activity</span>
        </Link>

        <div className="flex items-center justify-center">
          <Link
            href="/wallet/scan"
            aria-label="Scan or upload QR code"
            className={cn(
              "-mt-6 inline-flex h-[56px] w-[56px] items-center justify-center rounded-full",
              "bg-accent text-white shadow-[0_8px_24px_rgb(47_91_234/0.35),0_0_0_4px_rgb(246_246_244/0.92)]",
              "transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.95] hover:brightness-95",
            )}
          >
            <ScanIcon size={24} />
          </Link>
        </div>

        <Link
          href="/wallet/settings"
          aria-current={isSettings ? "page" : undefined}
          className={cn(
            "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-medium transition-colors duration-150",
            isSettings ? "text-accent" : "text-muted hover:text-ink",
          )}
        >
          <SettingsIcon size={20} />
          <span>Settings</span>
        </Link>

        {onLock ? (
          <button
            type="button"
            onClick={onLock}
            className="flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-medium text-muted transition-colors duration-150 hover:text-ink"
          >
            <LockIcon size={19} />
            <span>Lock</span>
          </button>
        ) : (
          <Link
            href="/wallet/unlock"
            className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11px] font-medium text-muted transition-colors duration-150 hover:text-ink"
          >
            <LockIcon size={19} />
            <span>Lock</span>
          </Link>
        )}
      </div>
    </nav>
  );
}
