import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { formatShortDate, isCredentialExpired } from "@/lib/types";
import type { StoredCredential } from "@/lib/types";
import { Pill } from "./ui";

export interface CredentialCardProps {
  credential: Pick<
    StoredCredential,
    "title" | "issuerName" | "issuerOrigin" | "expiresAt" | "addedAt"
  >;
  /** Line under the title; only checked documents have one. */
  note?: ReactNode;
  href?: string;
  className?: string;
}

/**
 * Brushed-sheen credential pass matching ./pngs/C-wallet/page-06.png:
 * - Cobalt left spine = Stored; Obsidian ink left spine = Expired
 * - Status pill strictly says "Stored" or "Expired" (never Valid/Verified/Active)
 */
export function CredentialCard({ credential, note, href, className }: CredentialCardProps) {
  const expired = isCredentialExpired(credential.expiresAt);
  const content = (
    <div
      className={cn(
        "relative overflow-hidden rounded-[12px] border border-line/12 bg-card shadow-[0_2px_10px_rgb(26_26_26/0.04)]",
        "border-l-[3px]",
        expired ? "border-l-ink" : "border-l-accent",
        href &&
          "transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgb(26_26_26/0.09)]",
        className,
      )}
    >
      {/* Brushed sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-bg/45 via-transparent to-bg/25"
      />
      {/* Faint vault-ring watermark */}
      <svg
        aria-hidden="true"
        viewBox="0 0 120 120"
        className="pointer-events-none absolute -right-5 -top-4 h-36 w-36 text-ink/[0.045]"
        fill="none"
        stroke="currentColor"
        strokeWidth="12"
      >
        <circle cx="60" cy="60" r="46" />
        <circle cx="60" cy="60" r="26" />
      </svg>

      <div className="relative p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-[13.5px] font-medium leading-[18px] text-ink">
            {credential.issuerName}
          </p>
          <Pill tone={expired ? "warn" : "neutral"} size="sm">
            {expired ? "Expired" : "Stored"}
          </Pill>
        </div>

        <h3
          className={cn(
            "mt-1.5 font-display text-[22px] font-semibold leading-[26px] tracking-[-0.015em]",
            expired ? "text-ink" : "text-accent",
          )}
        >
          {credential.title}
        </h3>
        {note}

        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line/10 pt-3.5 lg:grid-cols-[auto_1fr_auto]">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              Valid until
            </p>
            <p className="mt-0.5 font-mono text-[12px] font-medium text-ink num whitespace-nowrap">
              {formatShortDate(credential.expiresAt)}
            </p>
          </div>
          <div className="order-3 col-span-2 min-w-0 lg:order-2 lg:col-span-1">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              Issuer origin
            </p>
            <p className="mt-0.5 truncate font-mono text-[12px] font-medium text-ink">
              {credential.issuerOrigin}
            </p>
          </div>
          <div className="order-2 lg:order-3">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              Added
            </p>
            <p className="mt-0.5 font-mono text-[12px] font-medium text-ink num whitespace-nowrap">
              {formatShortDate(credential.addedAt)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {content}
      </Link>
    );
  }
  return content;
}
