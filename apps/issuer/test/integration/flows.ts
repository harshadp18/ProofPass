/** Issuance steps shared by the tests; every call goes through the real route handler. */
import { createPopJwt, generateP256, VCT, type JWK } from "@proofpass/core";
import type {
  CreateOfferResponse,
  OfferNonceResponse,
  RedeemResponse,
} from "@proofpass/core/api/issuer";
import { eq } from "drizzle-orm";
import { POST as loginRoute } from "@/app/api/v1/auth/login/route";
import { POST as createRoute } from "@/app/api/v1/offers/route";
import { POST as nonceRoute } from "@/app/api/v1/offers/[offerId]/nonce/route";
import { POST as redeemRoute } from "@/app/api/v1/offers/[offerId]/redeem/route";
import { db } from "@/db/client";
import { members, rateLimits } from "@/db/schema";
import { ADMIN_EMAIL, adminPassword, call, cookieFrom, ISSUER, PLATFORM } from "./helpers";

export const clearRateLimits = async () => void (await db().delete(rateLimits));

export const adminCookie = async () =>
  cookieFrom(
    await call(loginRoute, "/api/v1/auth/login", {
      body: { email: ADMIN_EMAIL, password: adminPassword() },
    }),
  );

export const memberId = async (ref: string) =>
  (await db().select({ id: members.id }).from(members).where(eq(members.memberRef, ref)))[0]!.id;

export interface Offer extends CreateOfferResponse {
  code: string;
}

export async function newOffer(
  cookie: string,
  ref = "DEMO-001",
  extra: Record<string, unknown> = {},
): Promise<Offer> {
  const res = await call(createRoute, "/api/v1/offers", {
    cookie,
    body: { memberId: await memberId(ref), vct: VCT.STUDENT_ENROLMENT, channel: "DIGITAL", ...extra },
  });
  if (res.status !== 201) throw new Error(`offer: ${res.status} ${await res.text()}`);
  const offer = (await res.json()) as CreateOfferResponse;
  return { ...offer, code: new URLSearchParams(new URL(offer.offerUrl!).hash.slice(1)).get("c")! };
}

type OfferRoute = typeof nonceRoute;
export const walletCall = (
  route: OfferRoute,
  offer: { offerId: string; code: string },
  body?: unknown,
) =>
  call(route, `/api/v1/offers/${offer.offerId}/x`, {
    method: "POST",
    body,
    origin: PLATFORM,
    params: { offerId: offer.offerId },
    headers: { "x-offer-code": offer.code },
  });

export const nonceFor = async (offer: Offer) =>
  ((await (await walletCall(nonceRoute, offer)).json()) as OfferNonceResponse).cNonce;

export async function redeem(
  offer: Offer,
  holder: JWK,
  override: { nonce?: string; audience?: string; now?: number } = {},
): Promise<Response> {
  const nonce = override.nonce ?? (await nonceFor(offer));
  const proof = await createPopJwt({
    holderPrivateJwk: holder,
    audience: override.audience ?? ISSUER,
    nonce,
    now: override.now ?? Math.floor(Date.now() / 1000),
  });
  return walletCall(redeemRoute, offer, { proof });
}

/** Offer and redeem in one step. */
export async function issue(cookie: string, ref?: string, extra?: Record<string, unknown>) {
  const offer = await newOffer(cookie, ref, extra);
  const holder = (await generateP256()).privateJwk;
  const res = await redeem(offer, holder);
  if (res.status !== 200) throw new Error(`redeem: ${res.status} ${await res.text()}`);
  return { offer, holder, ...((await res.json()) as RedeemResponse) };
}
