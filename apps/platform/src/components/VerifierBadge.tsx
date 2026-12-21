import { cn } from "@/lib/cn";
import { isPunycodeDomain } from "@/lib/share-summary";
import { Pill } from "./ui";
import { AlertTriangleIcon } from "./ui/icons";

export interface VerifierBadgeProps {
  name: string;
  domain: string;
  verified: boolean;
  className?: string;
}

/**
 * Displays a verifier's identity strictly without logos.
 * Domains are shown verbatim in JetBrains Mono (never decoded).
 * Punycode domains (xn--) trigger an explicit amber caution.
 * Unverified organisations render on a solid red card blocking Approve.
 */
export function VerifierBadge({ name, domain, verified, className }: VerifierBadgeProps) {
  const punycode = isPunycodeDomain(domain);

  if (!verified) {
    return (
      <div
        role="alert"
        className={cn(
          "overflow-hidden rounded-[12px] border border-bad/30 bg-card",
          className,
        )}
      >
        <div className="bg-bad/8 p-4">
          <div className="flex items-center gap-2 text-bad">
            <AlertTriangleIcon size={17} />
            <p className="text-[14px] font-semibold">Unverified organisation</p>
          </div>
          <p className="mt-2 font-display text-[17px] font-semibold text-ink">{name}</p>
          <p className="mt-0.5 font-mono text-[13px] text-ink break-all">{domain}</p>
          <p className="mt-2 text-[13px] leading-[18px] text-bad">
            This organisation is not verified. Do not share.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-[12px] border border-line/12 bg-bg p-4",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-[17px] font-semibold leading-[22px] text-ink">
            {name}
          </p>
          <p className="mt-1 font-mono text-[13px] font-medium text-ink break-all">
            {domain}
          </p>
        </div>
        <Pill tone="ok" size="sm">
          Verified domain
        </Pill>
      </div>

      {punycode && (
        <div
          role="alert"
          className="mt-3 overflow-hidden rounded-[8px] border border-warn/25 bg-card"
        >
          <div className="flex items-start gap-2 bg-warn/10 px-3 py-2 text-[13px] leading-[18px] text-warn">
            <AlertTriangleIcon size={15} className="mt-0.5" />
            <span>This domain uses special characters. Check it carefully.</span>
          </div>
        </div>
      )}
    </div>
  );
}
