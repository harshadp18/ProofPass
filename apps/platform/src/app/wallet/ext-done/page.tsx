"use client";

import { WalletShell } from "@/components/WalletShell";
import { Card, LinkButton } from "@/components/ui";
import { CheckCircleIcon } from "@/components/ui/icons";

/**
 * End of the extension flow (SPEC §9.29.4 step 5). Its address tells the extension to fetch the
 * result; the page itself knows no result, so it claims none.
 */
export default function ExtensionDonePage() {
  return (
    <WalletShell focused requireUnlock={false} maxWidth="lg">
      <Card surface="solid" padded="xl" className="shadow-[0_12px_36px_rgb(26_26_26/0.08)]">
        <div className="flex flex-col items-start gap-4">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-ink/20 bg-ink/8 text-ink">
            <CheckCircleIcon size={24} />
          </span>
          <div>
            <h1 className="font-display text-[30px] font-bold leading-[34px] text-ink">
              Back to the website
            </h1>
            <p className="mt-1 text-[16px] font-semibold text-muted">
              The ProofPass extension takes over from here.
            </p>
          </div>
          <p className="text-[13px] leading-[19px] text-muted">
            This tab closes by itself. If it stays open, close it and return to the website.
          </p>
          <LinkButton href="/wallet" variant="ghost">
            Back to wallet
          </LinkButton>
        </div>
      </Card>
    </WalletShell>
  );
}
