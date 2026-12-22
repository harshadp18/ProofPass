/** Links the wallet may open (SPEC §9.13), and the offer that waits for an unlocked wallet. */
import { b64uDecodeString } from "@proofpass/core";
import { Id22 } from "@proofpass/core";
import { OfferCodeHeader } from "@proofpass/core/api/issuer";
import { z } from "zod";
import { isTier2Enabled } from "@/lib/features";
import { PENDING_OFFER_SESSION_KEY } from "@/lib/store-constants";

/** An offer from the inbox has no code: the mailbox of its issuer opens it. */
const PendingOffer = z.object({
  iss: z.string().max(253),
  offerId: Id22,
  code: OfferCodeHeader.optional(),
});
export type PendingOffer = z.infer<typeof PendingOffer>;

export type WalletLink =
  | { kind: "request"; path: string }
  | { kind: "offer"; offer: PendingOffer }
  | { kind: "paper"; issuerOrigin: string; path: string };

export const platformOrigin = (): string =>
  process.env.NEXT_PUBLIC_PLATFORM_ORIGIN ?? window.location.origin;

/** Reads `#o=<base64url {iss, offerId}>&c=<code>`. */
export function parseOfferFragment(hash: string): PendingOffer | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  try {
    const target = JSON.parse(b64uDecodeString(params.get("o") ?? "")) as object;
    return PendingOffer.required().safeParse({ ...target, code: params.get("c") }).data ?? null;
  } catch {
    return null;
  }
}

/** The address of an inbox offer (SPEC §9.5). It holds no secret. */
export const inboxOfferPath = (iss: string, offerId: string): string =>
  `/wallet/offer?iss=${encodeURIComponent(iss)}&direct=${offerId}`;
export function parseInboxOffer(search: string): PendingOffer | null {
  const params = new URLSearchParams(search);
  const offer = { iss: params.get("iss"), offerId: params.get("direct") };
  return PendingOffer.safeParse(offer).data ?? null;
}

/** Null means `LINK_NOT_ALLOWED`. The issuer of an offer or paper link is resolved by the caller. */
export function parseWalletLink(input: string): WalletLink | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.origin === platformOrigin()) {
    const id = /^\/wallet\/r\/([^/]+)$/.exec(url.pathname)?.[1];
    if (id && Id22.safeParse(id).success) return { kind: "request", path: `/wallet/r/${id}` };
    const offer = url.pathname === "/wallet/offer" ? parseOfferFragment(url.hash) : null;
    return offer && { kind: "offer", offer };
  }
  const docId = /^\/d\/([^/]+)$/.exec(url.pathname)?.[1];
  if (isTier2Enabled() && docId && Id22.safeParse(docId).success)
    return {
      kind: "paper",
      issuerOrigin: url.origin,
      path: `/wallet/paper?iss=${encodeURIComponent(url.origin)}&doc=${docId}`,
    };
  return null;
}

/** The offer code never goes into an address; it waits in this tab only. */
export const savePendingOffer = (offer: PendingOffer): void =>
  window.sessionStorage.setItem(PENDING_OFFER_SESSION_KEY, JSON.stringify(offer));
export function readPendingOffer(): PendingOffer | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_OFFER_SESSION_KEY);
    return raw ? (PendingOffer.safeParse(JSON.parse(raw)).data ?? null) : null;
  } catch {
    return null;
  }
}
export const clearPendingOffer = (): void =>
  window.sessionStorage.removeItem(PENDING_OFFER_SESSION_KEY);
