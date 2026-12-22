/** Receipts, extension endpoints, redirect flow and API keys: TP-40 to TP-44, and F-25. */
import {
  createPresentation,
  randomB64u43,
  randomId22,
  secretHashHex,
  VCT,
} from "@proofpass/core";
import type {
  ExtCreateResponse,
  ExtResultResponse,
  ReceiptJwksResponse,
} from "@proofpass/core/api/extension";
import type {
  CreateApiKeyResponse,
  CreateRequestResponse,
  DeclineResponse,
  PresentationResponse,
  VerifierRequestResponse,
  WalletRequestResponse,
} from "@proofpass/core/api/platform";
import { verifyReceipt } from "@proofpass/core/receipt";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";
import { GET as jwksRoute } from "@/app/.well-known/proofpass-receipt-jwks.json/route";
import { POST as resultRoute } from "@/app/api/v1/ext/requests/[id]/result/route";
import { POST as extCreateRoute } from "@/app/api/v1/ext/requests/route";
import { POST as declineRoute } from "@/app/api/v1/requests/[id]/decline/route";
import { POST as presentRoute } from "@/app/api/v1/requests/[id]/presentation/route";
import { GET as walletRoute } from "@/app/api/v1/requests/[id]/route";
import { POST as revokeKeyRoute } from "@/app/api/v1/verifier/api-keys/[id]/revoke/route";
import { GET as listKeysRoute, POST as createKeyRoute } from "@/app/api/v1/verifier/api-keys/route";
import { POST as cancelRoute } from "@/app/api/v1/verifier/requests/[id]/cancel/route";
import { GET as pollRoute } from "@/app/api/v1/verifier/requests/[id]/route";
import { POST as createRoute } from "@/app/api/v1/verifier/requests/route";
import { db } from "@/db/client";
import { auditLog, rateLimits, verificationRequests, verifierApiKeys, verifiers } from "@/db/schema";
import { ENROLMENT_CLAIMS, FakeIssuer } from "./fake-issuer";
import {
  call,
  closeDb,
  errorCode,
  PARTNER_KEY,
  PLATFORM,
  prepare,
  signIn,
  VERIFIER_EMAIL,
  verifierPassword,
} from "./helpers";
import { TEST_EXTENSION_ID } from "./test-env";

const SITE = "https://unsobered.com";
const ADULT = { ...ENROLMENT_CLAIMS, ageOver21: true };
const EXTENSION = `chrome-extension://${TEST_EXTENSION_ID}`;
const college = new FakeIssuer(3905, "COLLEGE");

beforeAll(async () => {
  await prepare();
  await college.start();
  await college.register("Receipt College");
});
beforeEach(async () => void (await db().delete(rateLimits)));
afterAll(async () => {
  college.stop();
  await closeDb();
});

async function newFlow() {
  const nonce = randomB64u43();
  const body = {
    adapterId: "unsobered",
    siteOrigin: SITE,
    state: randomB64u43(),
    nonceHash: await secretHashHex(nonce),
  };
  return { nonce, body };
}
const extCreate = (body: unknown, origin: string | null = EXTENSION) =>
  call(extCreateRoute, "/x", { body, origin });
const extResult = (id: string, nonce: string, origin: string | null = EXTENSION) =>
  call(resultRoute, "/x", { body: { nonce }, params: { id }, origin });
const corsHeaders = (res: Response) =>
  [...res.headers.keys()].filter((h) => h.startsWith("access-control-"));

async function answer(requestId: string, claims: typeof ENROLMENT_CLAIMS): Promise<PresentationResponse> {
  const request = (await (
    await call(walletRoute, "/x", { params: { id: requestId } })
  ).json()) as WalletRequestResponse;
  const { credential, holder } = await college.issue(VCT.STUDENT_ENROLMENT, claims);
  const presentation = await createPresentation({
    credential,
    disclose: request.requiredClaims,
    holderPrivateJwk: holder,
    audience: request.audience,
    nonce: request.nonce,
    now: Math.floor(Date.now() / 1000),
  });
  const res = await call(presentRoute, "/x", { body: { presentation }, params: { id: requestId } });
  expect(res.status).toBe(200);
  return (await res.json()) as PresentationResponse;
}
const jwks = async () =>
  (await (await call(jwksRoute, "/x", { origin: null })).json()) as ReceiptJwksResponse;

describe("extension endpoints", () => {
  it("TP-40: only the extension may create a request, and only for a site on the list", async () => {
    const { body } = await newFlow();
    for (const origin of [null, PLATFORM, SITE, `chrome-extension://${"p".repeat(32)}`]) {
      const res = await extCreate(body, origin);
      expect([res.status, await errorCode(res)]).toEqual([403, "ORIGIN_NOT_ALLOWED"]);
      expect(corsHeaders(res)).toEqual([]);
    }
    for (const change of [
      { adapterId: "sula" },
      { siteOrigin: "https://www.unsobered.com" },
      { siteOrigin: "https://sulavineyards.com" },
    ]) {
      const res = await extCreate({ ...body, ...change });
      expect([res.status, await errorCode(res)]).toEqual([400, "EXT_SITE_NOT_ALLOWED"]);
    }
    // The policy cannot be chosen by the caller.
    expect((await extCreate({ ...body, policyId: "student-discount" })).status).toBe(400);

    const res = await extCreate(body);
    expect(res.status).toBe(201);
    expect(corsHeaders(res)).toEqual([]);
    const { requestId, walletUrl } = (await res.json()) as ExtCreateResponse;
    expect(walletUrl).toBe(`${PLATFORM}/wallet/r/${requestId}`);
    const request = (await (
      await call(walletRoute, "/x", { params: { id: requestId } })
    ).json()) as WalletRequestResponse;
    expect(request).toMatchObject({
      channel: "EXTENSION",
      siteOrigin: SITE,
      policy: { id: "age-over-21" },
      requiredClaims: ["ageOver21"],
      optionalClaims: [],
      verifier: { name: "ProofPass Extension", domainVerified: false },
    });
  });

  it("TP-41: the result needs the nonce and closes 120 s after the answer; TP-42: its receipt", async () => {
    const { nonce, body } = await newFlow();
    const { requestId } = (await (await extCreate(body)).json()) as ExtCreateResponse;

    expect((await extResult(requestId, nonce, PLATFORM)).status).toBe(403);
    const wrong = await extResult(requestId, randomB64u43());
    const unknown = await extResult(randomId22(), nonce);
    expect([wrong.status, unknown.status]).toEqual([404, 404]);
    expect(await wrong.text()).toBe(await unknown.text());
    const pending = await extResult(requestId, nonce);
    expect(await pending.json()).toEqual({ state: "PENDING", receipt: null });
    expect(corsHeaders(pending)).toEqual([]);

    const done = await answer(requestId, ADULT);
    expect(done.returnTo).toBe(`${PLATFORM}/wallet/ext-done?rid=${requestId}&state=${body.state}`);
    const res = await extResult(requestId, nonce);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { state, receipt } = (await res.json()) as ExtResultResponse;
    expect(state).toBe("COMPLETED");

    const keys = await jwks();
    expect(Object.keys(keys.keys[0]!)).not.toContain("d");
    const payload = await verifyReceipt(receipt!, {
      jwks: keys,
      iss: PLATFORM,
      aud: SITE,
      requestId,
      nonceHash: body.nonceHash,
      now: Math.floor(Date.now() / 1000),
    });
    expect(Object.keys(payload).sort()).toEqual(
      [
        ...["assurance", "aud", "channel", "code", "disclosedClaims", "evidence", "exp", "iat"],
        ...["iss", "jti", "nonceHash", "outcome", "policy"],
      ].sort(),
    );
    expect(payload).toMatchObject({
      outcome: "VERIFIED",
      disclosedClaims: { ageOver21: true },
      assurance: "ISSUED_BY_INSTITUTION",
    });
    expect(Object.keys(payload.disclosedClaims)).toEqual(["ageOver21"]);
    expect(JSON.stringify(payload)).not.toContain("Receipt College");
    expect(JSON.stringify(payload)).not.toContain(college.origin);

    // One audit row, however often the result is fetched.
    await extResult(requestId, nonce);
    const issued = await db()
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(and(eq(auditLog.action, "EXTENSION_RECEIPT_ISSUED"), eq(auditLog.target, requestId)));
    expect(issued).toHaveLength(1);

    await db()
      .update(verificationRequests)
      .set({ completedAt: sql`now() - interval '121 seconds'` })
      .where(eq(verificationRequests.id, requestId));
    const late = await extResult(requestId, nonce);
    expect([late.status, await errorCode(late)]).toEqual([410, "REQUEST_EXPIRED"]);
  });

  it("TP-43: a holder under 21 is VERIFIED with the claim false", async () => {
    const { nonce, body } = await newFlow();
    const { requestId } = (await (await extCreate(body)).json()) as ExtCreateResponse;
    await answer(requestId, ENROLMENT_CLAIMS);
    const { receipt } = (await (await extResult(requestId, nonce)).json()) as ExtResultResponse;
    const payload = await verifyReceipt(receipt!, {
      jwks: await jwks(),
      iss: PLATFORM,
      aud: SITE,
      requestId,
      nonceHash: body.nonceHash,
      now: Math.floor(Date.now() / 1000),
    });
    expect(payload).toMatchObject({ outcome: "VERIFIED", disclosedClaims: { ageOver21: false } });
  });

  it("a suspended system verifier closes the endpoint", async () => {
    const system = eq(verifiers.kind, "SYSTEM");
    await db().update(verifiers).set({ state: "SUSPENDED" }).where(system);
    const res = await extCreate((await newFlow()).body);
    await db().update(verifiers).set({ state: "ACTIVE" }).where(system);
    expect([res.status, await errorCode(res)]).toEqual([403, "VERIFIER_NOT_ACTIVE"]);
  });
});

const withKey = (key: string) => ({ authorization: `Bearer ${key}` });
/** A server call has a key and no Origin. */
const createWithKey = (body: object, key = PARTNER_KEY) =>
  call(createRoute, "/x", {
    body: { policyId: "age-over-18", optionalClaims: [], ...body },
    headers: withKey(key),
    origin: null,
  });
const pollWithKey = async (id: string) =>
  (await (
    await call(pollRoute, "/x", { headers: withKey(PARTNER_KEY), params: { id }, origin: null })
  ).json()) as VerifierRequestResponse;

describe("TP-44 redirect flow", () => {
  const good = "http://localhost:3002/verify/callback";

  it("refuses every return address that is not on the verified domain", async () => {
    const bad = [
      "https://evil.example/verify/callback",
      "http://sub.localhost:3002/verify/callback",
      "http://localhost.evil.example/verify/callback",
      "ftp://localhost/verify/callback",
      "javascript:alert(1)",
      "/verify/callback",
      "http://user:pw@localhost:3002/verify/callback",
      `${good}#fragment`,
      `${good}#`,
    ];
    for (const returnUrl of bad) {
      const res = await createWithKey({ returnUrl, state: randomB64u43() });
      expect([returnUrl, res.status, await errorCode(res)]).toEqual([returnUrl, 400, "BAD_RETURN_URL"]);
    }
    const long = `${good}?x=${"a".repeat(512)}`;
    expect((await createWithKey({ returnUrl: long, state: randomB64u43() })).status).toBe(400);
    expect((await createWithKey({ returnUrl: good })).status).toBe(400);
  });

  it("outside localhost it accepts only https on exactly the verified host", async () => {
    const cookie = await signIn(VERIFIER_EMAIL, verifierPassword());
    const create = async (returnUrl: string) =>
      (
        await call(createRoute, "/x", {
          cookie,
          body: { policyId: "age-over-18", optionalClaims: [], returnUrl, state: randomB64u43() },
        })
      ).status;
    expect(await create("https://acme-careers.example/cb")).toBe(201);
    expect(await create("http://acme-careers.example/cb")).toBe(400);
    expect(await create("https://acme-careers.example:8443/cb")).toBe(400);
    expect(await create("https://www.acme-careers.example/cb")).toBe(400);
    expect(await create(good)).toBe(400);
  });

  it("returns with the id and the state and without the outcome; decline returns too", async () => {
    const state = randomB64u43();
    const { requestId } = (await (
      await createWithKey({ returnUrl: `${good}?film=1`, state })
    ).json()) as CreateRequestResponse;
    const expected = `${good}?film=1&pp_request=${requestId}&pp_state=${state}`;
    expect((await answer(requestId, ENROLMENT_CLAIMS)).returnTo).toBe(expected);
    const result = await pollWithKey(requestId);
    expect(result).toMatchObject({ outcome: "VERIFIED", disclosedClaims: { ageOver18: true } });
    const receipt = await verifyReceipt(result.receipt!, {
      jwks: await jwks(),
      iss: PLATFORM,
      aud: "https://localhost",
      requestId,
      nonceHash: null,
      now: Math.floor(Date.now() / 1000),
    });
    expect(receipt).toMatchObject({ channel: "REDIRECT", outcome: "VERIFIED" });

    const second = (await (
      await createWithKey({ returnUrl: good, state })
    ).json()) as CreateRequestResponse;
    const declined = await call(declineRoute, "/x", { body: {}, params: { id: second.requestId } });
    expect(((await declined.json()) as DeclineResponse).returnTo).toBe(
      `${good}?pp_request=${second.requestId}&pp_state=${state}`,
    );
    expect(await pollWithKey(second.requestId)).toMatchObject({
      state: "DECLINED",
      outcomeCode: "HOLDER_DECLINED",
    });
  });
});

describe("API keys (F-25)", () => {
  type Created = z.output<typeof CreateApiKeyResponse>;

  it("TP-34: a key and a session together get 400; guessing keys is limited", async () => {
    const cookie = await signIn(VERIFIER_EMAIL, verifierPassword());
    const both = await call(createRoute, "/x", {
      cookie,
      headers: withKey(PARTNER_KEY),
      body: { policyId: "age-over-18", optionalClaims: [] },
    });
    expect(both.status).toBe(400);
    const codes: number[] = [];
    for (let i = 0; i < 21; i++) codes.push((await createWithKey({}, "wrong")).status);
    expect(codes.slice(0, 20).every((c) => c === 401)).toBe(true);
    expect(codes[20]).toBe(429);
    expect((await createWithKey({})).status).toBe(201);
  });

  it("TP-34: a key can create, read and cancel, but not for a suspended verifier; no log holds it", async () => {
    const written = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const { requestId } = (await (await createWithKey({})).json()) as CreateRequestResponse;
    expect((await pollWithKey(requestId)).state).toBe("PENDING");
    const cancel = await call(cancelRoute, "/x", {
      method: "POST",
      headers: withKey(PARTNER_KEY),
      params: { id: requestId },
      origin: null,
    });
    expect(cancel.status).toBe(204);
    const cinema = eq(verifiers.domain, "localhost");
    await db().update(verifiers).set({ state: "SUSPENDED" }).where(cinema);
    const refused = await createWithKey({});
    await db().update(verifiers).set({ state: "ACTIVE" }).where(cinema);
    const logged = written.mock.calls.join("");
    written.mockRestore();
    expect([refused.status, await errorCode(refused)]).toEqual([403, "VERIFIER_NOT_ACTIVE"]);
    expect(logged).not.toContain(PARTNER_KEY);
  });

  it("TP-34: shows a key once, stores its hash, allows five, and a revoked key stops working", async () => {
    const cookie = await signIn(VERIFIER_EMAIL, verifierPassword());
    const create = () => call(createKeyRoute, "/x", { cookie, body: { label: "Test site" } });
    const keys: Created[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await create();
      expect(res.headers.get("cache-control")).toBe("no-store");
      keys.push((await res.json()) as Created);
    }
    expect(await errorCode(await create())).toBe("API_KEY_LIMIT");
    const listed = await (await call(listKeysRoute, "/x", { cookie })).text();
    for (const { key, prefix } of keys) {
      expect(listed).toContain(prefix);
      expect(listed).not.toContain(key);
    }
    const stored = await db().select().from(verifierApiKeys);
    for (const { key } of keys) {
      expect(JSON.stringify(stored)).not.toContain(key);
      expect(stored.map((k) => k.keyHash)).toContain(await secretHashHex(key));
    }
    expect((await createWithKey({}, keys[0]!.key)).status).toBe(201);
    for (const { id } of keys) {
      const res = await call(revokeKeyRoute, "/x", { cookie, method: "POST", params: { id } });
      expect(res.status).toBe(204);
    }
    expect((await createWithKey({}, keys[0]!.key)).status).toBe(401);
    // A key works on the request endpoints only.
    const list = await call(listKeysRoute, "/x", { headers: withKey(PARTNER_KEY) });
    expect(list.status).toBe(401);
  });
});
