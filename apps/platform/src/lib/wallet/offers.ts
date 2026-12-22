/** Receiving a credential from an invite link (SPEC §9.5). */
import {
  createPopJwt,
  decodeDisclosure,
  generateP256,
  parseCompactJwt,
  splitCredential,
  thumbprint,
  type JWK,
} from "@proofpass/core";
import { ClaimRecord } from "@proofpass/core";
import {
  OfferNonceResponse,
  OfferPreviewResponse,
  RedeemResponse,
} from "@proofpass/core/api/issuer";
import { IssuerResolveResponse } from "@proofpass/core/api/platform";
import { apiFetch, ApiError } from "@/lib/api-client";
import type { PendingOffer } from "./links";
import type { VaultCredential } from "./vault";

/** The registered, active issuer behind an origin, or null. */
export async function resolveIssuer(origin: string): Promise<IssuerResolveResponse | null> {
  try {
    const issuer = await apiFetch(`/api/v1/issuers/resolve?origin=${encodeURIComponent(origin)}`, {
      schema: IssuerResolveResponse,
    });
    return issuer.state === "ACTIVE" && issuer.origin === origin ? issuer : null;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

type Mailboxes = Record<string, string>;
/** Only the mailbox of this issuer, never another one. */
function authOf({ iss, code }: PendingOffer, mailboxes: Mailboxes): Record<string, string> {
  if (code) return { "x-offer-code": code };
  return Object.hasOwn(mailboxes, iss) ? { "x-mailbox-secret": mailboxes[iss]! } : {};
}

/** Call only after `resolveIssuer(offer.iss)` returned an issuer. */
export const previewOffer = (
  offer: PendingOffer,
  mailboxes: Mailboxes,
): Promise<OfferPreviewResponse> =>
  apiFetch(`${offer.iss}/api/v1/offers/${offer.offerId}/preview`, {
    method: "POST",
    headers: authOf(offer, mailboxes),
    schema: OfferPreviewResponse,
  });

export class InvalidCredentialError extends Error {
  constructor() {
    super("The credential received was invalid.");
    this.name = "InvalidCredentialError";
  }
}

export async function redeemOffer(
  offer: PendingOffer,
  issuer: IssuerResolveResponse,
  preview: OfferPreviewResponse,
  mailboxes: Mailboxes,
): Promise<VaultCredential> {
  const { privateJwk, publicJwk } = await generateP256();
  const url = `${offer.iss}/api/v1/offers/${offer.offerId}`;
  const headers = authOf(offer, mailboxes);
  const { cNonce } = await apiFetch(`${url}/nonce`, {
    method: "POST",
    headers,
    schema: OfferNonceResponse,
  });
  const proof = await createPopJwt({
    holderPrivateJwk: privateJwk,
    audience: offer.iss,
    nonce: cNonce,
    now: Math.floor(Date.now() / 1000),
  });
  const { credential } = await apiFetch(`${url}/redeem`, {
    method: "POST",
    headers,
    body: { proof },
    schema: RedeemResponse,
  });
  const { claims, expiresAt } = await checkCredential(credential, issuer.origin, preview.vct, publicJwk);
  return {
    id: crypto.randomUUID(),
    iss: issuer.origin,
    issuerName: issuer.name,
    vct: preview.vct,
    sdJwt: credential,
    holderPrivateJwk: privateJwk as VaultCredential["holderPrivateJwk"],
    claims,
    expiresAt,
    addedAt: new Date().toISOString(),
    source: offer.code ? "DIGITAL_OFFER" : "DIRECT_OFFER",
  };
}

/** Step 6: nothing is stored unless it is bound to our key and every disclosure is signed. */
export async function checkCredential(
  credential: string,
  iss: string,
  vct: string,
  publicJwk: JWK,
) {
  try {
    const { issuerJwt, disclosures } = splitCredential(credential);
    const { payload } = parseCompactJwt(issuerJwt);
    const signed = payload._sd as string[];
    const decoded = await Promise.all(disclosures.map(decodeDisclosure));
    const holder = (payload.cnf as { jwk: JWK }).jwk;
    if (
      payload.iss !== iss ||
      payload.vct !== vct ||
      (await thumbprint(holder)) !== (await thumbprint(publicJwk)) ||
      decoded.some((d) => !signed.includes(d.digest))
    )
      throw new InvalidCredentialError();
    return {
      claims: ClaimRecord.parse(Object.fromEntries(decoded.map((d) => [d.name, d.value]))),
      expiresAt: new Date((payload.exp as number) * 1000).toISOString(),
      evidence: payload.pp_evidence,
    };
  } catch {
    throw new InvalidCredentialError();
  }
}
