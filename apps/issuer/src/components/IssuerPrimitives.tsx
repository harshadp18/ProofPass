import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function BrandMark({ size = 19, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v6M12 15v6M3 12h6M15 12h6" />
    </svg>
  );
}

export function UserIcon({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <img
      src="/icons/user.png"
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      className={cn("shrink-0 object-contain select-none opacity-75", className)}
    />
  );
}

export function Backdrop() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 pointer-events-none select-none overflow-hidden bg-bg"
    >
      <picture className="block h-full w-full">
        <source media="(min-width: 768px)" srcSet="/images/bg-vault-desktop.webp" />
        <img
          src="/images/bg-vault-mobile.webp"
          alt=""
          className="h-full w-full object-cover object-[70%_65%]"
        />
      </picture>
      <div className="absolute inset-0 bg-bg/38 reeded" />
    </div>
  );
}

export function Pill({
  tone = "neutral",
  dot = false,
  children,
}: {
  tone?: "ok" | "warn" | "bad" | "accent" | "neutral" | "obsidian";
  dot?: boolean;
  children: ReactNode;
}) {
  const styles = {
    ok: "bg-ok/10 border-ok/25 text-ok",
    warn: "bg-warn/10 border-warn/25 text-warn",
    bad: "bg-bad/10 border-bad/25 text-bad",
    accent: "bg-accent/10 border-accent/25 text-accent",
    neutral: "bg-ink/6 border-ink/15 text-muted",
    obsidian: "bg-ink border-ink text-white",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap",
        styles[tone],
      )}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={cn("h-1.5 w-1.5 rounded-full bg-current", tone === "accent" && "pulse-dot")}
        />
      )}
      {children}
    </span>
  );
}

export function TxLink({ txHash }: { txHash: string }) {
  const short = txHash.length > 14 ? `${txHash.slice(0, 6)}…${txHash.slice(-4)}` : txHash;
  return (
    <a
      href={`https://sepolia.basescan.org/tx/${encodeURIComponent(txHash)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-[44px] items-center gap-1.5 font-mono text-[12.5px] font-medium text-accent underline underline-offset-4 hover:opacity-80"
    >
      <span>{short}</span>
      <span aria-hidden="true">↗</span>
    </a>
  );
}

export function CheckIcon({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function AlertIcon({ size = 17, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}
