"use client";

import type { ReactNode } from "react";
import { TopNav } from "./ui";
import type { TopNavLink } from "./ui";
import { Button } from "./ui";

export interface PortalShellProps {
  wordmark: string;
  wordmarkHref?: string;
  links: TopNavLink[];
  userEmail?: string;
  onSignOut?: () => void;
  children: ReactNode;
  maxWidth?: "5xl" | "6xl";
}

/**
 * Shell C — Portals (Verifier, Admin, Issuer).
 * Top navigation bar ONLY — strictly zero sidebars across all viewports.
 */
export function PortalShell({
  wordmark,
  wordmarkHref = "/",
  links,
  userEmail,
  onSignOut,
  children,
}: PortalShellProps) {
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <TopNav
        variant="portal"
        wordmark={wordmark}
        wordmarkHref={wordmarkHref}
        links={links}
        userEmail={userEmail}
        onSignOut={
          onSignOut ? (
            <Button variant="secondary" onClick={onSignOut}>
              Sign out
            </Button>
          ) : undefined
        }
      />
      <main className="mx-auto max-w-5xl px-4 py-8 md:px-6 md:py-10">
        {children}
      </main>
    </div>
  );
}
