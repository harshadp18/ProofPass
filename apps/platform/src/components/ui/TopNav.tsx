import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { BrandMark, MenuIcon, UserIcon } from "./icons";

export interface TopNavLink {
  href: string;
  label: string;
  active?: boolean;
  badge?: number;
}

export interface TopNavProps {
  variant?: "wallet" | "portal";
  wordmark: string;
  wordmarkHref?: string;
  links?: TopNavLink[];
  rightSlot?: ReactNode;
  userEmail?: string;
  onSignOut?: ReactNode;
  className?: string;
}

/**
 * Single-row sticky top navigation bar (no sidebars in any portal).
 * - variant="wallet": frosted glass-nav h-16 (h-14 on mobile)
 * - variant="portal": solid bg-card border-b border-line/15 h-16, 2px cobalt active underline, mobile <details> Menu
 */
export function TopNav({
  variant = "portal",
  wordmark,
  wordmarkHref = "/",
  links = [],
  rightSlot,
  userEmail,
  onSignOut,
  className,
}: TopNavProps) {
  return (
    <header
      className={cn(
        "sticky top-0 z-30 border-b border-line/12",
        variant === "wallet"
          ? "h-14 md:h-16 glass-nav"
          : "h-16 bg-card border-b border-line/15",
        className,
      )}
    >
      <div
        className={cn(
          "mx-auto flex h-full items-center justify-between gap-4 px-4 md:px-6",
          variant === "wallet" ? "max-w-5xl" : "max-w-5xl",
        )}
      >
        <Link
          href={wordmarkHref}
          className="inline-flex min-h-[44px] items-center gap-2.5 font-display text-[16px] font-bold tracking-[-0.01em] text-ink whitespace-nowrap"
        >
          <BrandMark size={19} className="text-ink" />
          <span>{wordmark}</span>
        </Link>

        {links.length > 0 && (
          <nav aria-label="Primary" className="hidden h-full items-center gap-1 md:flex">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-full items-center gap-1.5 px-3 text-[14px] font-medium whitespace-nowrap transition-colors duration-150",
                  item.active
                    ? "text-ink border-b-2 border-accent"
                    : "text-muted hover:text-ink border-b-2 border-transparent",
                )}
              >
                <span>{item.label}</span>
                {typeof item.badge === "number" && item.badge > 0 && (
                  <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-white num">
                    {item.badge}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        )}

        <div className="flex items-center gap-3">
          {userEmail && (
            <span className="hidden items-center gap-1.5 font-mono text-[12px] text-muted lg:inline-flex truncate max-w-[220px]">
              <UserIcon size={14} className="opacity-70" />
              <span className="truncate">{userEmail}</span>
            </span>
          )}
          <div className={cn(variant === "portal" ? "hidden md:flex items-center gap-2" : "flex items-center gap-2")}>
            {rightSlot}
            {onSignOut}
          </div>

          {variant === "portal" && (links.length > 0 || onSignOut || rightSlot) && (
            <details className="relative md:hidden">
              <summary className="inline-flex min-h-[44px] list-none items-center gap-1.5 rounded-[8px] border border-line/18 bg-card px-3 text-[14px] font-medium text-ink cursor-pointer [&::-webkit-details-marker]:hidden">
                <MenuIcon size={18} />
                <span>Menu</span>
              </summary>
              <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-60 rounded-[12px] border border-line/15 bg-card p-2 shadow-[0_12px_32px_rgb(26_26_26/0.12)] enter-soft">
                <nav aria-label="Mobile menu" className="flex flex-col">
                  {links.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={item.active ? "page" : undefined}
                      className={cn(
                        "flex min-h-[44px] items-center justify-between rounded-[8px] px-3 text-[14px] font-medium",
                        item.active ? "bg-accent/8 text-accent" : "text-ink hover:bg-bg",
                      )}
                    >
                      <span>{item.label}</span>
                      {typeof item.badge === "number" && item.badge > 0 && (
                        <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-white num">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  ))}
                </nav>
                {(userEmail || rightSlot || onSignOut) && (
                  <div className="mt-2 flex flex-col gap-2 border-t border-line/12 pt-2">
                    {userEmail && (
                      <span className="px-3 font-mono text-[12px] text-muted truncate">
                        {userEmail}
                      </span>
                    )}
                    {rightSlot}
                    {onSignOut}
                  </div>
                )}
              </div>
            </details>
          )}
        </div>
      </div>
    </header>
  );
}
