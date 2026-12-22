import {
  createPresentation,
  generateP256,
  randomB64u43,
  verifyPresentationCore,
  VCT,
  type JWK,
} from "@proofpass/core";
import type { OfferPreviewResponse, RedeemResponse } from "@proofpass/core/api/issuer";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as metadata } from "@/app/.well-known/jwt-vc-issuer/route";
import { GET as credentialRoute } from "@/app/api/v1/credentials/[id]/route";
import { GET as housekeepingRoute, POST as housekeepingPost } from "@/app/api/v1/internal/housekeeping/route";
import { GET as membersRoute } from "@/app/api/v1/members/route";
import { POST as createRoute } from "@/app/api/v1/offers/route";
import { POST as nonceRoute, OPTIONS as nonceOptions } from "@/app/api/v1/offers/[offerId]/nonce/route";
import { POST as previewRoute, OPTIONS as previewOptions } from "@/app/api/v1/offers/[offerId]/preview/route";
import { POST as redeemRoute, OPTIONS as redeemOptions } from "@/app/api/v1/offers/[offerId]/redeem/route";
import { db } from "@/db/client";
import { auditLog, credentials, members, offers } from "@/db/schema";
import { resetEnv } from "@/env";
import { adminCookie, clearRateLimits, issue, memberId, newOffer, redeem, walletCall } from "./flows";
import { call, closeDb, errorCode, ISSUER, PLATFORM, prepare } from "./helpers";

let cookie: string;
beforeAll(async () => {
  await prepare();
  cookie = await adminCookie();
});
beforeEach(clearRateLimits);
afterEach(() => void vi.useRealTimers());
afterAll(closeDb);

const issuerKeys = async () =>
  ((await (await metadata(new Request(`${ISSUER}/x`))).json()) as { jwks: { keys: (JWK & { kid: string })[] } })
    .jwks.keys;

/** Presents every claim and checks it with core, using the served metadata. */
async function claimsOf(credential: string, holder: JWK, vct: string, disclose: string[]) {
  const nonce = randomB64u43();
  const now = Math.floor(Date.now() / 1000);
  const presentation = await createPresentation({
    credential,
    disclose,
    holderPrivateJwk: holder,
    audience: PLATFORM,
    nonce,
    now,
  });
  const keys = await issuerKeys();
  const result = await verifyPresentationCore(
    presentation,
    { audience: PLATFORM, nonce, vcts: [vct], requiredClaims: disclose, optionalClaims: [] },
    {
      resolveIssuerKey: async (iss, kid) => {
        const publicJwk = keys.find((k) => k.kid === kid);
        return iss === ISSUER && publicJwk
          ? { ok: true, publicJwk }
          : { ok: false, outcome: "REJECTED", code: "UNKNOWN_SIGNING_KEY" };
      },
      issuerKind: () => "COLLEGE",
      acceptTestEvidence: false,
    },
    now,
  );
  if (!result.ok) throw new Error(result.code);
  return result.disclosedClaims;
}

const ENROLMENT = ["currentStudent", "institutionName", "programme", "academicYear", "ageOver18", "ageOver21"];

describe("TI-02 digital offer", () => {
  it("goes from offer to a credential that core verifies", async () => {
    const offer = await newOffer(cookie);
    expect(offer.offerUrl).toMatch(new RegExp(`^${PLATFORM}/wallet/offer#o=[\\w-]+&c=[\\w-]{43}$`));
    const days = (new Date(offer.expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeCloseTo(7, 2); // TI-21, DIGITAL part

    const preview = (await (await walletCall(previewRoute, offer)).json()) as OfferPreviewResponse;
    expect(preview).toMatchObject({
      issuer: { name: "Demo College of Engineering", origin: ISSUER },
      vctDisplayName: "Student enrolment",
      claimNames: expect.arrayContaining(ENROLMENT),
    });

    const holder = (await generateP256()).privateJwk;
    const res = await redeem(offer, holder);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { credential } = (await res.json()) as RedeemResponse;
    expect(await claimsOf(credential, holder, VCT.STUDENT_ENROLMENT, ENROLMENT)).toEqual({
      currentStudent: true,
      institutionName: "Demo College of Engineering",
      programme: "B.E. Computer Engineering",
      academicYear: "2025-26",
      ageOver18: true,
      ageOver21: true,
    });
    const [row] = await db().select().from(credentials).where(eq(credentials.id, offer.credentialId));
    expect(row).toMatchObject({ state: "ISSUED" });
    expect(row!.holderThumbprint).toHaveLength(43);
  });

  it("issues semester results and degrees, and refuses what the records do not support", async () => {
    const result = await issue(cookie, "DEMO-002", { vct: VCT.SEMESTER_RESULT, semester: 1 });
    expect(await claimsOf(result.credential, result.holder, VCT.SEMESTER_RESULT, ["result", "sgpa"])).toEqual({
      result: "PASS",
      sgpa: 7.95,
    });
    const degree = await issue(cookie, "DEMO-005", { vct: VCT.DEGREE });
    expect(await claimsOf(degree.credential, degree.holder, VCT.DEGREE, ["graduationYear"])).toEqual({
      graduationYear: 2024,
    });
    const refuse = async (ref: string, extra: object) =>
      errorCode(
        await call(createRoute, "/api/v1/offers", {
          cookie,
          body: { memberId: await memberId(ref), channel: "DIGITAL", vct: VCT.STUDENT_ENROLMENT, ...extra },
        }),
      );
    expect(await refuse("DEMO-005", {})).toBe("MEMBER_NOT_ACTIVE");
    expect(await refuse("DEMO-001", { vct: VCT.DEGREE })).toBe("NO_DEGREE");
    expect(await refuse("DEMO-001", { vct: VCT.SEMESTER_RESULT, semester: 2 })).toBe("NOT_FOUND");
    expect(await refuse("DEMO-001", { vct: VCT.EMPLOYMENT })).toBe("VCT_NOT_ALLOWED");
    expect(await refuse("DEMO-001", { channel: "PAPER" })).toBe("VALIDATION_FAILED");
  });
});

describe("offer rules", () => {
  it("TI-03: a second redeem gets 409", async () => {
    const { offer, holder } = await issue(cookie);
    const nonce = await walletCall(nonceRoute, offer);
    expect(nonce.status).toBe(409);
    const again = await redeem(offer, holder, { nonce: randomB64u43() });
    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe("ALREADY_REDEEMED");
  });

  it("two redeems at the same time give one credential", async () => {
    const offer = await newOffer(cookie);
    const nonce = ((await (await walletCall(nonceRoute, offer)).json()) as { cNonce: string }).cNonce;
    const holders = await Promise.all([generateP256(), generateP256()]);
    const all = await Promise.all(holders.map((h) => redeem(offer, h.privateJwk, { nonce })));
    expect(all.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("TI-04: five wrong codes lock the offer and the credential", async () => {
    const offer = await newOffer(cookie);
    const wrong = { ...offer, code: randomB64u43() };
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await walletCall(previewRoute, wrong)).status);
    expect(statuses).toEqual([401, 401, 401, 401, 423]);
    expect((await walletCall(previewRoute, offer)).status).toBe(423);
    const [row] = await db().select().from(credentials).where(eq(credentials.id, offer.credentialId));
    expect(row!.state).toBe("LOCKED");
  });

  it("TI-06: a proof with a wrong nonce, audience or time gets 400 BAD_PROOF", async () => {
    const offer = await newOffer(cookie);
    const holder = (await generateP256()).privateJwk;
    const now = Math.floor(Date.now() / 1000);
    for (const bad of [{ nonce: randomB64u43() }, { audience: PLATFORM }, { now: now - 600 }]) {
      const good = "nonce" in bad ? {} : { nonce: await walletCall(nonceRoute, offer).then(async (r) => ((await r.json()) as { cNonce: string }).cNonce) };
      const res = await redeem(offer, holder, { ...good, ...bad });
      expect(res.status).toBe(400);
      expect(await errorCode(res)).toBe("BAD_PROOF");
    }
    // The offer is still good.
    expect((await redeem(offer, holder)).status).toBe(200);
  });

  it("TI-28: an expired offer answers 410 on read; housekeeping needs GET and the secret", async () => {
    const offer = await newOffer(cookie);
    await db().update(offers).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(offers.id, offer.offerId));
    expect((await walletCall(previewRoute, offer)).status).toBe(410);
    const [row] = await db().select().from(offers).where(eq(offers.id, offer.offerId));
    expect(row!.state).toBe("EXPIRED");

    const path = "/api/v1/internal/housekeeping";
    expect((await call(housekeepingRoute, path)).status).toBe(401);
    expect((await call(housekeepingRoute, path, { headers: { authorization: "Bearer x" } })).status).toBe(401);
    expect((await call(housekeepingPost, path, { method: "POST" })).status).toBe(405);
    const ok = await call(housekeepingRoute, path, {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    expect(ok.status).toBe(200);
    expect(await db().select().from(auditLog).where(eq(auditLog.action, "HOUSEKEEPING"))).toHaveLength(1);
  });
});

describe("TI-13 CORS", () => {
  it("allows only the platform on the wallet endpoints", async () => {
    for (const options of [previewOptions, nonceOptions, redeemOptions]) {
      const res = await options();
      expect(res.status).toBe(204);
      expect(Object.fromEntries(res.headers)).toMatchObject({
        "access-control-allow-origin": PLATFORM,
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type, x-offer-code, x-mailbox-secret",
        "access-control-max-age": "600",
      });
      expect(res.headers.has("access-control-allow-credentials")).toBe(false);
    }
    const offer = await newOffer(cookie);
    const from = (origin: string | null) =>
      call(redeemRoute, "/x", {
        body: { proof: "x" },
        origin,
        params: { offerId: offer.offerId },
        headers: { "x-offer-code": offer.code },
      });
    for (const origin of [null, "https://evil.example"]) {
      const res = await from(origin);
      expect(res.status).toBe(403);
      expect(res.headers.get("access-control-allow-origin")).toBe(PLATFORM);
    }
    // Errors carry the header too, so the wallet can read them.
    const bad = await from(PLATFORM);
    expect(bad.status).toBe(400);
    expect(bad.headers.get("access-control-allow-origin")).toBe(PLATFORM);
    // Admin routes send no CORS headers.
    const admin = await call(membersRoute, "/api/v1/members", { cookie });
    expect(admin.headers.has("access-control-allow-origin")).toBe(false);
  });
});

describe("TI-18 age facts", () => {
  const setBirthDate = async (birthDate: string) =>
    db().update(members).set({ birthDate }).where(eq(members.memberRef, "DEMO-004"));
  const over18 = async () => {
    const { credential, holder, offer } = await issue(cookie, "DEMO-004");
    const { ageOver18 } = await claimsOf(credential, holder, VCT.STUDENT_ENROLMENT, ["ageOver18"]);
    return { credential, offer, ageOver18 };
  };

  it("turns true on the 18th birthday and not one day before", async () => {
    const day = (offset: number) => {
      const d = new Date(Date.now() + offset * 86_400_000);
      return `${d.getUTCFullYear() - 18}${d.toISOString().slice(4, 10)}`;
    };
    await setBirthDate(day(0));
    expect((await over18()).ageOver18).toBe(true);
    await setBirthDate(day(1));
    expect((await over18()).ageOver18).toBe(false);
  });

  it("treats 29 February as 1 March in a non-leap year", async () => {
    await setBirthDate("2012-02-29");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-02-28T12:00:00Z") });
    expect((await over18()).ageOver18).toBe(false);
    vi.setSystemTime(new Date("2030-03-01T12:00:00Z"));
    expect((await over18()).ageOver18).toBe(true);
  });

  it("never shows the birth date", async () => {
    await setBirthDate("2001-02-03");
    const { credential, offer } = await over18();
    const [jwt, ...disclosures] = credential.split("~");
    const texts = [jwt!.split(".")[1]!, ...disclosures].map((p) => Buffer.from(p, "base64url").toString());
    texts.push(
      await (await call(membersRoute, "/api/v1/members?q=DEMO-004", { cookie })).text(),
      await (
        await call(credentialRoute, "/x", { cookie, params: { id: offer.credentialId } })
      ).text(),
    );
    expect(texts.at(-1)).toContain("DEMO-004");
    for (const t of texts) expect(t).not.toMatch(/2001-02-03|birth/i);
  });
});

describe("TI-27 bridge", () => {
  afterEach(() => {
    process.env.ISSUER_KIND = "COLLEGE";
    resetEnv();
  });
  it("has no members and no offers", async () => {
    const offer = await newOffer(cookie);
    process.env.ISSUER_KIND = "BRIDGE";
    resetEnv();
    expect((await call(membersRoute, "/api/v1/members", { cookie })).status).toBe(404);
    expect((await call(createRoute, "/api/v1/offers", { cookie, body: {} })).status).toBe(404);
    expect((await walletCall(previewRoute, offer)).status).toBe(404);
  });
});
