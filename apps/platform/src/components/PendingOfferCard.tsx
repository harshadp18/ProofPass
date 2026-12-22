"use client";

import { useEffect, useState } from "react";
import { DocumentQrIcon } from "@/components/ui/icons";
import { readPendingOffer } from "@/lib/wallet/links";
import { resolveIssuer } from "@/lib/wallet/offers";
import { hostOf } from "@/lib/wallet/view";

/** Name of the issuer whose invite link waits for this wallet, or null. */
export function usePendingIssuer(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    const offer = readPendingOffer();
    if (!offer) return;
    let active = true;
    resolveIssuer(offer.iss)
      .then((issuer) => issuer?.name ?? hostOf(offer.iss))
      .catch(() => hostOf(offer.iss))
      .then((found) => active && setName(found));
    return () => {
      active = false;
    };
  }, []);
  return name;
}

export function PendingOfferCard({ issuerName, step }: { issuerName: string; step: string }) {
  return (
    <div className="mt-4 rounded-[10px] border border-line/12 bg-card p-3.5 text-[13.5px] leading-[19px] text-ink enter-soft">
      <div className="flex items-start gap-2.5">
        <DocumentQrIcon size={17} className="mt-0.5 text-accent" />
        <p>
          You&apos;re adding a credential from{" "}
          <strong className="font-semibold">{issuerName}</strong>. First, {step}.
        </p>
      </div>
    </div>
  );
}
