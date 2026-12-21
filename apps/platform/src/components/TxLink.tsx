import { cn } from "@/lib/cn";

export interface TxLinkProps {
  txHash: string;
  className?: string;
}

export function truncateHash(hash: string): string {
  if (hash.length <= 14) return hash;
  return `${hash.slice(0, 6)}…${hash.slice(-4)}`;
}

export function TxLink({ txHash, className }: TxLinkProps) {
  const url = `https://sepolia.basescan.org/tx/${encodeURIComponent(txHash)}`;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex min-h-[44px] items-center gap-1.5 font-mono text-[12.5px] font-medium text-accent underline underline-offset-4 hover:opacity-80",
        className,
      )}
    >
      <span>{truncateHash(txHash)}</span>
      <svg
        width={13}
        height={13}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      </svg>
    </a>
  );
}
