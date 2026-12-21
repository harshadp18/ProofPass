import type { DirectOffer, OpenRequest } from "./types";

export interface InboxState {
  offers: DirectOffer[];
  openRequests: OpenRequest[];
}

export function filterActiveOpenRequests(
  requests: OpenRequest[],
  nowMs = Date.now(),
): OpenRequest[] {
  return requests.filter((req) => {
    const ms = Date.parse(req.expiresAt);
    return Number.isNaN(ms) || ms > nowMs;
  });
}

export function filterActiveOffers(
  offers: DirectOffer[],
  nowMs = Date.now(),
): DirectOffer[] {
  return offers.filter((offer) => {
    const ms = Date.parse(offer.expiresAt);
    return Number.isNaN(ms) || ms > nowMs;
  });
}

export function computeInboxCount(
  offers: DirectOffer[],
  openRequests: OpenRequest[],
  nowMs = Date.now(),
): number {
  return (
    filterActiveOffers(offers, nowMs).length +
    filterActiveOpenRequests(openRequests, nowMs).length
  );
}

export function mergeDirectOffers(
  existing: DirectOffer[],
  incoming: DirectOffer[],
): DirectOffer[] {
  const map = new Map<string, DirectOffer>();
  for (const offer of existing) map.set(offer.id, offer);
  for (const offer of incoming) map.set(offer.id, offer);
  return Array.from(map.values()).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}

export function generateMailboxSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
