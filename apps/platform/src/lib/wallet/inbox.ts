"use client";

/**
 * What waits for a wallet account: requests from verifiers and offers from its issuers (F-14, F-24,
 * DV-52). The wallet asks for it while it is open and visible; nothing is pushed.
 */
import { deriveMailboxSecret } from "@proofpass/core/mailbox";
import { InboxResponse, type OfferPreviewResponse } from "@proofpass/core/api/issuer";
import { WalletInboxResponse } from "@proofpass/core/api/platform";
import { useEffect } from "react";
import { create } from "zustand";
import { apiFetch } from "@/lib/api-client";
import { platformOrigin } from "./links";
import { mergeRequests } from "./merge-requests";
import { resolveIssuer } from "./offers";
import { useOpenRequests, useWalletStore } from "./store";
import type { OpenRequest } from "./vault";

const POLL_MS = 5_000;

export interface InboxOffer extends Pick<OfferPreviewResponse, "vctDisplayName" | "claimNames"> {
  offerId: string;
  iss: string;
  issuerName: string;
  expiresAt: string;
}
interface InboxState {
  requests: OpenRequest[];
  offers: InboxOffer[];
}
const EMPTY: InboxState = { requests: [], offers: [] };
export const useInboxStore = create<InboxState>(() => EMPTY);

const readPlatform = (secret: string) =>
  apiFetch("/api/v1/wallet/inbox", {
    headers: { "x-mailbox-secret": secret },
    schema: WalletInboxResponse,
  });

export const isAccountEmail = (username: string): boolean => username.includes("@");

/**
 * Checks a wallet account and returns its mailbox secret per origin. The password stays here: each
 * server gets only the secret of its own mailbox.
 */
export async function openAccount(
  email: string,
  password: string,
): Promise<Record<string, string>> {
  const platform = platformOrigin();
  const secret = await deriveMailboxSecret(password, platform, email);
  const { issuerOrigins } = await readPlatform(secret);
  const mailboxes: Record<string, string> = { [platform]: secret };
  for (const origin of issuerOrigins)
    if (await resolveIssuer(origin))
      mailboxes[origin] = await deriveMailboxSecret(password, origin, email);
  return mailboxes;
}

async function readOffers(origin: string, secret: string): Promise<InboxOffer[]> {
  const { issuer, items } = await apiFetch(`${origin}/api/v1/inbox`, {
    headers: { "x-mailbox-secret": secret },
    schema: InboxResponse,
  });
  return items.map((item) => ({ ...item, iss: origin, issuerName: issuer.name }));
}

// Another account, or none, must never see what arrived for the last one.
useWalletStore.subscribe((now, before) => {
  if (now.key !== before.key) useInboxStore.setState(EMPTY);
});

let running: { key: CryptoKey | null; done: Promise<void> } | null = null;
/** An origin that does not answer keeps what it said last time. */
export function refreshInbox(): Promise<void> {
  const { vault, key } = useWalletStore.getState();
  if (running?.key === key) return running.done;
  const done = (async () => {
    const platform = platformOrigin();
    const mailboxes = Object.entries(vault?.mailboxes ?? {});
    const now = useInboxStore.getState();
    const [requests, ...offers] = await Promise.all([
      vault?.mailboxes[platform]
        ? readPlatform(vault.mailboxes[platform]).then(
            (r) => r.requests.map(({ createdAt, ...rest }) => ({ ...rest, openedAt: createdAt })),
            () => now.requests,
          )
        : [],
      ...mailboxes
        .filter(([origin]) => origin !== platform)
        .map(([origin, secret]) =>
          readOffers(origin, secret).catch(() => now.offers.filter((o) => o.iss === origin)),
        ),
    ]);
    if (key && useWalletStore.getState().key === key)
      useInboxStore.setState({ requests, offers: offers.flat() });
  })().finally(() => {
    if (running?.key === key) running = null;
  });
  running = { key, done };
  return done;
}

/** Polls while the wallet is unlocked and its tab is visible. It does not count as activity. */
export function useInboxPolling(): void {
  const active = useWalletStore(
    (s) => s.status === "UNLOCKED" && Object.keys(s.vault?.mailboxes ?? {}).length > 0,
  );
  useEffect(() => {
    if (!active) {
      useInboxStore.setState(EMPTY);
      return;
    }
    const tick = () => {
      if (!document.hidden) void refreshInbox();
    };
    tick();
    const timer = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [active]);
}

export function useInbox(): InboxState {
  const { requests, offers } = useInboxStore();
  const opened = useOpenRequests();
  const answered = useWalletStore((s) => s.receipts);
  return { requests: mergeRequests(requests, opened, answered), offers };
}
export function useInboxCount(): number {
  const { requests, offers } = useInbox();
  return requests.length + offers.length;
}
