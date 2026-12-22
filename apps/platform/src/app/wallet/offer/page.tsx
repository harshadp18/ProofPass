"use client";

import type { OfferPreviewResponse } from "@proofpass/core/api/issuer";
import type { IssuerResolveResponse } from "@proofpass/core/api/platform";
import { VCT_DISPLAY_NAMES } from "@proofpass/core/vct";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { WalletShell } from "@/components/WalletShell";
import { Banner, Button, Card, LinkButton, Pill } from "@/components/ui";
import { CheckIcon } from "@/components/ui/icons";
import { ApiError, messageOf } from "@/lib/api-client";
import { formatDateTime } from "@/lib/types";
import { refreshInbox } from "@/lib/wallet/inbox";
import {
  clearPendingOffer,
  parseInboxOffer,
  parseOfferFragment,
  readPendingOffer,
  savePendingOffer,
  type PendingOffer,
} from "@/lib/wallet/links";
import {
  InvalidCredentialError,
  previewOffer,
  redeemOffer,
  resolveIssuer,
} from "@/lib/wallet/offers";
import { useWalletStore } from "@/lib/wallet/store";
import { claimLabel, hostOf } from "@/lib/wallet/view";

const mailboxes = () => useWalletStore.getState().vault?.mailboxes ?? {};

interface Problem {
  tone: "warn" | "bad";
  title: string;
  text: string;
  /** Trying the same link again can work. */
  retry: boolean;
}

function problemOf(error: unknown): Problem {
  if (error instanceof InvalidCredentialError)
    return { tone: "bad", title: "Not added", text: error.message, retry: false };
  const code = error instanceof ApiError ? error.code : "INTERNAL";
  const text = messageOf(error);
  switch (code) {
    case "ALREADY_REDEEMED":
      return { tone: "warn", title: "Already used", text, retry: false };
    case "OFFER_EXPIRED":
      return { tone: "warn", title: "Offer expired", text, retry: false };
    case "LOCKED":
      return { tone: "bad", title: "Offer locked", text, retry: false };
    case "NOT_FOUND":
    case "BAD_OFFER_CODE":
      return {
        tone: "bad",
        title: "Link not valid",
        text: "This invite link is not valid. Ask the issuer for a new one.",
        retry: false,
      };
    default:
      return { tone: "warn", title: "Something went wrong", text, retry: true };
  }
}

export default function WalletOfferPage() {
  const router = useRouter();
  const status = useWalletStore((s) => s.status);
  const init = useWalletStore((s) => s.init);
  const addCredential = useWalletStore((s) => s.addCredential);
  const showToast = useWalletStore((s) => s.showToast);

  const [offer, setOffer] = useState<PendingOffer | null>(null);
  const [issuer, setIssuer] = useState<IssuerResolveResponse | null>(null);
  const [preview, setPreview] = useState<OfferPreviewResponse | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  // The code moves from the address bar to sessionStorage before anything else happens.
  useEffect(() => {
    void init();
    const take = () => {
      if (window.location.hash) {
        const fromLink = parseOfferFragment(window.location.hash);
        window.history.replaceState(null, "", window.location.pathname);
        if (fromLink) savePendingOffer(fromLink);
        else clearPendingOffer();
      } else if (window.location.search) {
        const fromInbox = parseInboxOffer(window.location.search);
        window.history.replaceState(null, "", window.location.pathname);
        if (fromInbox) savePendingOffer(fromInbox);
      }
      setOffer(readPendingOffer());
      if (!readPendingOffer()) {
        setProblem({
          tone: "bad",
          title: "Link not valid",
          text: "This invite link is not valid. Ask the issuer for a new one.",
          retry: false,
        });
        setLoading(false);
      }
    };
    take();
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, [init]);

  const load = useCallback(async (pending: PendingOffer) => {
    setLoading(true);
    setProblem(null);
    setIssuer(null);
    setPreview(null);
    try {
      const found = await resolveIssuer(pending.iss);
      setIssuer(found);
      if (found) setPreview(await previewOffer(pending, mailboxes()));
      else
        setProblem({
          tone: "bad",
          title: "Issuer not registered",
          text: "This issuer is not registered with ProofPass.",
          retry: false,
        });
    } catch (e) {
      setProblem(problemOf(e));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (status === "NO_VAULT") router.replace("/wallet/setup?next=/wallet/offer");
    else if (status === "LOCKED") router.replace("/wallet/unlock?next=/wallet/offer");
    else if (status === "UNLOCKED" && offer) void load(offer);
  }, [status, offer, load, router]);

  const blocked = problem !== null && !problem.retry;
  // A dead link must not come back after the next unlock.
  useEffect(() => {
    if (blocked) clearPendingOffer();
  }, [blocked]);

  if (status !== "UNAVAILABLE" && (status !== "UNLOCKED" || loading)) {
    return (
      <div className="relative min-h-dvh flex items-center justify-center p-6">
        <Backdrop variant="ambient" position="fixed" />
        <Card surface="glass" padded="lg" className="text-center">
          <span className="inline-block h-6 w-6 rounded-full border-2 border-ink/20 border-t-accent spin-soft" />
          <p className="mt-3 text-[14px] text-muted">Securing offer link…</p>
        </Card>
      </div>
    );
  }

  async function handleAdd() {
    if (!offer || !issuer || !preview || blocked || adding) return;
    setAdding(true);
    setProblem(null);
    try {
      await addCredential(await redeemOffer(offer, issuer, preview, mailboxes()));
      clearPendingOffer();
      void refreshInbox();
      showToast("Credential added");
      router.replace("/wallet");
    } catch (e) {
      setProblem(problemOf(e));
      setAdding(false);
    }
  }

  function handleCancel() {
    clearPendingOffer();
    router.replace("/wallet");
  }

  return (
    <WalletShell
      focused
      backHref="/wallet"
      titlePill="Credential offer"
      maxWidth="lg"
    >
      {(offer || problem) && (
        <Card surface="solid" padded="xl" className="shadow-[0_12px_36px_rgb(26_26_26/0.08)]">
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
            Credential offer
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
            Add a credential
          </h1>

          {offer && (
            <div className="mt-5 flex flex-wrap items-start justify-between gap-3 border-b border-line/10 pb-4">
              <div>
                <p className="text-[15px] font-semibold text-ink">
                  {issuer?.name ?? hostOf(offer.iss)}
                </p>
                <p className="mt-0.5 font-mono text-[12.5px] text-muted">{hostOf(offer.iss)}</p>
              </div>
              {(issuer || blocked) && (
                <Pill tone={issuer ? "ok" : "bad"} size="sm">
                  {issuer ? "Verified issuer" : "Unknown issuer"}
                </Pill>
              )}
            </div>
          )}

          {problem && (
            <Banner tone={problem.tone} title={problem.title} className="mt-4">
              {problem.text}
            </Banner>
          )}

          {preview && (
            <>
              <h2 className="mt-5 font-display text-[22px] font-semibold leading-[28px] text-ink">
                {VCT_DISPLAY_NAMES[preview.vct]}
              </h2>
              <p className="mt-3 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                It can prove:
              </p>

              <ul className="mt-2 divide-y divide-line/10">
                {preview.claimNames.map((key) => (
                  <li key={key} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="inline-flex items-center gap-2 text-[14.5px] text-ink">
                      <CheckIcon size={15} className="text-accent" />
                      <span>{claimLabel(key)}</span>
                    </span>
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.07em] text-muted">
                      Provable
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 rounded-[10px] border border-line/10 bg-bg px-4 py-3 text-[13px] text-muted">
                Expires{" "}
                <span className="font-mono font-medium text-ink num">
                  {formatDateTime(preview.expiresAt)}
                </span>
              </div>
            </>
          )}

          <p className="mt-4 text-[13px] leading-[19px] text-muted">
            Nothing is shared when you add it. You choose what to share each time a verifier asks.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              variant="primary"
              loading={adding}
              disabled={blocked}
              onClick={() => void (preview ? handleAdd() : offer && load(offer))}
            >
              {preview || blocked ? "Add to my wallet" : "Try again"}
            </Button>
            <Button variant="secondary" onClick={handleCancel}>
              Cancel
            </Button>
            {blocked && (
              <LinkButton href="/wallet" variant="ghost">
                Back to wallet
              </LinkButton>
            )}
          </div>
        </Card>
      )}
    </WalletShell>
  );
}
