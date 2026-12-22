/** The wallet of a linked student finds and redeems offers without a link (F-24, DV-52). */
import {
  createPopJwt,
  demoStudentEmail,
  deriveMailboxSecret,
  generateP256,
  randomB64u43,
  splitCredential,
} from "@proofpass/core";
import type { InboxResponse, OfferNonceResponse, RedeemResponse } from "@proofpass/core/api/issuer";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { GET as inboxRoute, OPTIONS as inboxOptions } from "@/app/api/v1/inbox/route";
import { POST as resetRoute } from "@/app/api/v1/internal/demo/reset/route";
import { POST as nonceRoute } from "@/app/api/v1/offers/[offerId]/nonce/route";
import { POST as previewRoute } from "@/app/api/v1/offers/[offerId]/preview/route";
import { POST as redeemRoute } from "@/app/api/v1/offers/[offerId]/redeem/route";
import { db } from "@/db/client";
import { offers, walletLinks } from "@/db/schema";
import { adminCookie, clearRateLimits, newOffer } from "./flows";
import { call, closeDb, errorCode, ISSUER, PLATFORM, prepare, STUDENT_PASSWORD } from "./helpers";

let cookie: string;
let three: string;
let four: string;
beforeAll(async () => {
  await prepare();
  cookie = await adminCookie();
  const secret = (ref: string) => deriveMailboxSecret(STUDENT_PASSWORD, ISSUER, demoStudentEmail(ref));
  three = await secret("DEMO-003");
  four = await secret("DEMO-004");
});
beforeEach(clearRateLimits);
afterAll(closeDb);

const inbox = (secret: string) =>
  call(inboxRoute, "/api/v1/inbox", { origin: PLATFORM, headers: { "x-mailbox-secret": secret } });
const waiting = async (secret: string) =>
  ((await (await inbox(secret)).json()) as InboxResponse).items.map((i) => i.offerId);
const open = (route: typeof nonceRoute, offerId: string, secret: string, body?: unknown) =>
  call(route, `/api/v1/offers/${offerId}/x`, {
    method: "POST",
    body,
    origin: PLATFORM,
    params: { offerId },
    headers: { "x-mailbox-secret": secret },
  });

it("lists an offer in the student's own inbox and issues it there", async () => {
  const { offerId } = await newOffer(cookie, "DEMO-003");
  const res = await inbox(three);
  expect(res.headers.get("access-control-allow-origin")).toBe(PLATFORM);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const { items } = (await res.json()) as InboxResponse;
  const item = items.find((i) => i.offerId === offerId)!;
  expect(item.claimNames).toContain("currentStudent");
  // Names of facts, never their values.
  expect(JSON.stringify(items)).not.toContain("Demo Student");
  expect(await waiting(four)).not.toContain(offerId);

  expect((await open(previewRoute, offerId, three)).status).toBe(200);
  const { cNonce } = (await (await open(nonceRoute, offerId, three)).json()) as OfferNonceResponse;
  const holder = (await generateP256()).privateJwk;
  const now = Math.floor(Date.now() / 1000);
  const proof = await createPopJwt({ holderPrivateJwk: holder, audience: ISSUER, nonce: cNonce, now });
  const redeemed = await open(redeemRoute, offerId, three, { proof });
  expect(redeemed.status).toBe(200);
  const { credential } = (await redeemed.json()) as RedeemResponse;
  expect(splitCredential(credential).disclosures.length).toBeGreaterThan(0);
  expect(await waiting(three)).not.toContain(offerId);
  expect(await errorCode(await open(previewRoute, offerId, three))).toBe("ALREADY_REDEEMED");
});

it("does not open another student's offer, and locks it after five attempts", async () => {
  const { offerId } = await newOffer(cookie, "DEMO-003");
  for (const secret of [four, randomB64u43(), "x", four])
    expect(await errorCode(await open(nonceRoute, offerId, secret))).toBe("BAD_OFFER_CODE");
  expect(await errorCode(await open(nonceRoute, offerId, four))).toBe("LOCKED");
  const [row] = await db().select().from(offers).where(eq(offers.id, offerId));
  expect(row!.state).toBe("LOCKED");
});

it("refuses an unknown mailbox and answers the preflight", async () => {
  expect(await errorCode(await inbox(randomB64u43()))).toBe("BAD_MAILBOX");
  const headers = (await inboxOptions()).headers;
  expect(headers.get("access-control-allow-headers")).toContain("x-mailbox-secret");
});

it("keeps the wallet links on a demo reset", async () => {
  const reset = await call(resetRoute, "/x", { cookie, body: { confirm: "RESET DEMO" } });
  expect(reset.status).toBe(204);
  expect(await db().select().from(walletLinks)).toHaveLength(5);
  expect(await waiting(three)).toEqual([]);
});
