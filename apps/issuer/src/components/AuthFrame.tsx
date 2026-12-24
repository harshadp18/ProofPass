"use client";

import Link from "next/link";
import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { isTier2Enabled } from "@/lib/features";
import { useIssuer } from "@/lib/issuer-context";
import { Backdrop, BrandMark, UserIcon } from "./IssuerPrimitives";

const TABS = [
  { href: "/login", label: "Log in" },
  { href: "/signup", label: "Sign up" },
] as const;

/** Page of the log-in and sign-up forms: brand bar, card, name of this issuer, the two tabs. */
export function AuthFrame({
  active,
  intro,
  children,
}: {
  active: (typeof TABS)[number]["href"];
  intro: string;
  children: ReactNode;
}) {
  const { kind, displayName, origin, platformOrigin } = useIssuer();
  return (
    <div className="relative min-h-dvh flex flex-col text-ink">
      <Backdrop />

      <header className="relative z-20 mx-auto flex h-[76px] w-full max-w-[1440px] items-center justify-between px-5 md:px-10">
        {/* Signed out, "/" only leads back here, so the brand opens the main platform. */}
        <a href={platformOrigin} className="inline-flex min-h-[44px] items-center gap-2 text-[13px] font-bold uppercase tracking-[0.12em] text-ink">
          <BrandMark size={19} />
          <span>ProofPass Issuer</span>
        </a>
        {isTier2Enabled() && (
          <Link href="/d/doc-dce-deg-2026" className="inline-flex min-h-[44px] items-center text-[13.5px] font-medium text-ink hover:text-accent">
            Public paper check →
          </Link>
        )}
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-16 pt-4">
        <div className="w-full max-w-[440px] rounded-[16px] glass p-6 md:p-7">
          <div className="flex items-center gap-2">
            <UserIcon size={15} />
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
              {kind} · {new URL(origin).host}
            </p>
          </div>
          <h1 className="mt-2 font-display text-[28px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
            {displayName}
          </h1>
          <p className="mt-1 text-[14px] text-muted">{intro}</p>

          <nav
            aria-label="Log in or sign up"
            className="mt-5 grid grid-cols-2 rounded-[10px] border border-line/12 bg-bg p-1"
          >
            {TABS.map((tab) => (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={tab.href === active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-[44px] items-center justify-center rounded-[7px] px-3 text-[14px] font-medium",
                  tab.href === active
                    ? "bg-card text-ink shadow-[0_1px_3px_rgb(26_26_26/0.09)]"
                    : "text-muted hover:text-ink",
                )}
              >
                {tab.label}
              </Link>
            ))}
          </nav>
          {children}
        </div>
      </main>
    </div>
  );
}

export function AuthField({
  label,
  helper,
  ...input
}: { label: string; helper?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
      {label}
      <input
        {...input}
        required
        className="min-h-[44px] rounded-[8px] border border-line/20 bg-card px-3.5 text-[15px] text-ink"
      />
      {helper && <span className="font-normal text-muted">{helper}</span>}
    </label>
  );
}

export function AuthSubmit({ loading, children }: { loading: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={loading}
      className="mt-1 disabled:cursor-not-allowed disabled:opacity-45 min-h-[48px] w-full cursor-pointer rounded-[8px] bg-ink text-[15px] font-semibold text-white transition-all hover:bg-ink/88 active:scale-[0.98]"
    >
      {children}
    </button>
  );
}
