"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useIssuer } from "@/lib/issuer-context";
import { useSession } from "@/lib/session";
import { ErrorNotice, PortalState } from "./PortalState";
import { BrandMark, UserIcon } from "./IssuerPrimitives";

/**
 * Top navigation bar ONLY — zero sidebar anywhere in the Issuer Portal.
 * Wordmark dynamically renders `ProofPass Issuer · {displayName}`.
 */
export function IssuerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { displayName, kind, platformOrigin } = useIssuer();
  const { user, error, signOut, signOutError } = useSession();
  const links = [
    { href: "/", label: "Credentials", active: pathname === "/" || pathname.startsWith("/credentials") },
    // The bridge has no members and no offers (D-26).
    ...(kind === "BRIDGE"
      ? []
      : [{ href: "/issue", label: "Issue", active: pathname.startsWith("/issue") }]),
  ];

  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="sticky top-0 z-30 h-16 border-b border-line/15 bg-card">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between gap-4 px-4 md:px-6">
          {/* The brand opens the main platform; "Credentials" is the home of this portal. */}
          <a
            href={platformOrigin}
            className="inline-flex min-h-[44px] min-w-0 items-center gap-2 font-display text-[15px] font-bold tracking-[-0.01em] text-ink"
          >
            <BrandMark size={19} />
            <span className="truncate">
              ProofPass Issuer · {displayName}
            </span>
          </a>

          <nav aria-label="Primary" className="hidden h-full items-center gap-1 md:flex">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "inline-flex h-full items-center border-b-2 px-3 text-[14px] font-medium whitespace-nowrap transition-colors",
                  item.active
                    ? "border-accent text-ink"
                    : "border-transparent text-muted hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 font-mono text-[12px] text-muted lg:inline-flex">
              <UserIcon size={14} />
              <span className="truncate max-w-[180px]">{user?.email}</span>
            </span>

            <button
              type="button"
              onClick={() => void signOut()}
              className="hidden min-h-[44px] cursor-pointer items-center rounded-[8px] border border-line/18 bg-card px-3.5 text-[13.5px] font-medium text-ink transition-all hover:border-line/40 active:scale-[0.98] md:inline-flex"
            >
              Sign out
            </button>

            <details className="relative md:hidden">
              <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center rounded-[8px] border border-line/18 bg-card px-3 text-[13.5px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                Menu
              </summary>
              <div className="absolute right-0 top-[calc(100%+8px)] z-40 w-56 rounded-[12px] border border-line/15 bg-card p-2 shadow-[0_12px_32px_rgb(26_26_26/0.12)] enter-soft">
                {links.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex min-h-[44px] items-center rounded-[8px] px-3 text-[14px] font-medium",
                      item.active ? "bg-accent/8 text-accent" : "text-ink hover:bg-bg",
                    )}
                  >
                    {item.label}
                  </Link>
                ))}
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="mt-1 flex min-h-[44px] w-full cursor-pointer items-center rounded-[8px] border-t border-line/10 px-3 pt-1 text-left text-[14px] font-medium text-ink hover:bg-bg"
                >
                  Sign out
                </button>
              </div>
            </details>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 md:px-6 md:py-10">
        {signOutError !== null && (
          <div className="mb-6">
            <ErrorNotice error={signOutError} />
          </div>
        )}
        {user ? children : <PortalState error={error} />}
      </main>
    </div>
  );
}
