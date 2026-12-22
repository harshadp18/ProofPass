/** Rules around a verification: chain state, keys, limits, locks, sessions, logs and audit. */
import { createChainPublicClient, createChainWalletClient, createRegistryWriter } from "@proofpass/chain";
import {
  createPresentation,
  issuerIdHash,
  kidToBytes32,
  PLATFORM_AUDIT_ACTIONS,
  randomB64u43,
  VCT,
} from "@proofpass/core";
import type { CreateRequestResponse, PresentationResponse, WalletRequestResponse } from "@proofpass/core/api/platform";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as resetRoute } from "@/app/api/v1/admin/demo/reset/route";
import { POST as approveRoute } from "@/app/api/v1/admin/verifiers/[id]/approve/route";
import { POST as suspendRoute } from "@/app/api/v1/admin/verifiers/[id]/suspend/route";
import { POST as loginRoute } from "@/app/api/v1/auth/login/route";
import { GET as meRoute } from "@/app/api/v1/auth/me/route";
import { POST as extCreateRoute } from "@/app/api/v1/ext/requests/route";
import {
  DELETE as housekeepingDelete,
  GET as housekeepingRoute,
  POST as housekeepingPost,
} from "@/app/api/v1/internal/housekeeping/route";
import { POST as presentRoute } from "@/app/api/v1/requests/[id]/presentation/route";
import { POST as declineRoute } from "@/app/api/v1/requests/[id]/decline/route";
import { GET as walletRoute } from "@/app/api/v1/requests/[id]/route";
import { POST as createRoute } from "@/app/api/v1/verifier/requests/route";
import { db } from "@/db/client";
import { auditLog, rateLimits, sessions, users, verificationRequests as r, verifierApiKeys, verifiers } from "@/db/schema";
import { env, resetEnv } from "@/env";
import { registryWriter } from "@/server/chain";
import { log, redact } from "@/server/log";
import { ipHash, rateLimitIp } from "@/server/rate-limit";
import { ENROLMENT_CLAIMS, FakeIssuer, newKey, type Issued } from "./fake-issuer";
import { ADMIN_EMAIL, adminPassword, call, closeDb, cookieFrom, errorCode, prepare, signIn, VERIFIER_EMAIL, verifierPassword } from "./helpers";
import { hardhatKey, TEST_EXTENSION_ID } from "./test-env";

const college = new FakeIssuer(3921, "COLLEGE");
let cookie: string;
let admin: string;

beforeAll(async () => {
  await prepare();
  cookie = await signIn(VERIFIER_EMAIL, verifierPassword());
  admin = await signIn(ADMIN_EMAIL, adminPassword());
  await college.start();
  await college.register("Security College");
});
beforeEach(async () => void (await db().delete(rateLimits)));
afterAll(async () => {
  college.stop();
  await closeDb();
});

async function newRequest(): Promise<WalletRequestResponse> {
  const created = await call(createRoute, "/x", {
    cookie,
    body: { policyId: "student-discount", optionalClaims: [] },
  });
  const { requestId } = (await created.json()) as CreateRequestResponse;
  return (await (await call(walletRoute, "/x", { params: { id: requestId } })).json()) as WalletRequestResponse;
}
const present = (issued: Issued, request: WalletRequestResponse, disclose = ["currentStudent"]) =>
  createPresentation({
    credential: issued.credential,
    disclose,
    holderPrivateJwk: issued.holder,
    audience: request.audience,
    nonce: request.nonce,
    now: Math.floor(Date.now() / 1000),
  });
const post = (id: string, presentation: string) =>
  call(presentRoute, "/x", { body: { presentation }, params: { id } });
const answer = async (issued: Issued, disclose?: string[]) => {
  const request = await newRequest();
  const res = await post(request.requestId, await present(issued, request, disclose));
  return (await res.json()) as PresentationResponse;
};
const student = () => college.issue(VCT.STUDENT_ENROLMENT, ENROLMENT_CLAIMS);
const setRow = (id: string, values: Partial<typeof r.$inferInsert> | Record<string, unknown>) =>
  db().update(r).set(values).where(eq(r.id, id));
const rowOf = async (id: string) => (await db().select().from(r).where(eq(r.id, id)))[0]!;
const housekeeping = (secret = process.env.CRON_SECRET) =>
  call(housekeepingRoute, "/x", { origin: null, headers: { authorization: `Bearer ${secret}` } });

describe("issuer and key state onchain", () => {
  it("TP-08: an issuer suspended onchain is refused, also while the database says ACTIVE", async () => {
    const issued = await student();
    await registryWriter().setIssuerActive(issuerIdHash(college.origin), false);
    expect(await answer(issued)).toMatchObject({ outcome: "REJECTED", code: "ISSUER_INACTIVE_ONCHAIN" });
    await registryWriter().setIssuerActive(issuerIdHash(college.origin), true);
    expect(await answer(issued)).toMatchObject({ outcome: "VERIFIED" });
  });

  it("TP-10: a retired key counts only for what it signed before", async () => {
    const { chain } = env();
    const publicClient = createChainPublicClient(chain);
    const controller = createRegistryWriter({
      publicClient,
      walletClient: createChainWalletClient(chain, hardhatKey(1)),
      address: chain.registryAddress,
    });
    const id = issuerIdHash(college.origin);
    const old = college.keys[0]!;
    const current = await newKey();
    await controller.addKey(id, kidToBytes32(current.kid));
    const { blockNumber } = await controller.retireKey(id, kidToBytes32(old.kid));
    // Status lists are signed with the current key from now on; the old one stays listed.
    college.keys = [current, old];
    const retiredAt = Number((await publicClient.getBlock({ blockNumber })).timestamp);
    const signedAt = (iat: number) =>
      college.issue(VCT.STUDENT_ENROLMENT, ENROLMENT_CLAIMS, old, undefined, iat);

    expect(await answer(await signedAt(retiredAt - 1))).toMatchObject({ outcome: "VERIFIED" });
    // `iat` holds only the day, so the first later value is the next day.
    expect(await answer(await signedAt(retiredAt + 86_400))).toMatchObject({
      outcome: "REJECTED",
      code: "SIGNING_KEY_NOT_AUTHORISED",
    });
    expect(await answer(await student())).toMatchObject({ outcome: "VERIFIED" });
  });
});

describe("what is shared", () => {
  it("TP-15: a missing required claim is INCOMPLETE, and so is a decline", async () => {
    expect(await answer(await student(), [])).toMatchObject({
      outcome: "INCOMPLETE",
      code: "REQUIRED_CLAIM_MISSING",
      disclosedClaimNames: [],
    });
    const { requestId } = await newRequest();
    expect((await call(declineRoute, "/x", { body: {}, params: { id: requestId } })).ok).toBe(true);
    expect(await rowOf(requestId)).toMatchObject({
      state: "DECLINED",
      outcome: "INCOMPLETE",
      outcomeCode: "HOLDER_DECLINED",
      nonce: null,
    });
  });

  it("TP-16: a claim that nobody asked for makes the proof invalid", async () => {
    // An optional claim of the policy, but the verifier did not select it.
    const result = await answer(await student(), ["currentStudent", "institutionName"]);
    expect(result).toMatchObject({ outcome: "REJECTED", code: "UNREQUESTED_DISCLOSURE" });
    expect(JSON.stringify(await db().select().from(r).where(eq(r.outcomeCode, "UNREQUESTED_DISCLOSURE")))).not.toContain(
      String(ENROLMENT_CLAIMS.institutionName),
    );
  });
});

describe("limits and locks", () => {
  it("TP-19: a body over 64 KB and a presentation over 32,768 characters are refused", async () => {
    const { requestId } = await newRequest();
    const large = await post(requestId, "x".repeat(64 * 1024));
    expect([large.status, await errorCode(large)]).toEqual([413, "PAYLOAD_TOO_LARGE"]);
    const other = await newRequest();
    const long = await post(other.requestId, "x".repeat(32_769));
    expect(await long.json()).toMatchObject({ outcome: "REJECTED", code: "PRESENTATION_TOO_LARGE" });
    // A false content-length does not help.
    const lying = await call(presentRoute, "/x", {
      body: { presentation: "x".repeat(64 * 1024) },
      params: { id: requestId },
      headers: { "content-length": "10" },
    });
    expect(lying.status).toBe(413);
    expect(await rowOf(requestId)).toMatchObject({ state: "PENDING", attempts: 0 });
  });

  it("TP-24: a second proof waits while one is checked; TP-25: an old lock is free again", async () => {
    const request = await newRequest();
    const presentation = await present(await student(), request);
    const lock = (seconds: number) =>
      setRow(request.requestId, {
        state: "VERIFYING",
        verifyingUntil: sql`now() + make_interval(secs => ${seconds})`,
      });
    await lock(30);
    const busy = await post(request.requestId, presentation);
    expect([busy.status, await errorCode(busy)]).toEqual([409, "REQUEST_BUSY"]);

    await lock(-1);
    expect((await housekeeping()).status).toBe(200);
    expect(await rowOf(request.requestId)).toMatchObject({ state: "PENDING", verifyingUntil: null });

    await lock(-1);
    const done = await post(request.requestId, presentation);
    expect(await done.json()).toMatchObject({ outcome: "VERIFIED" });
  });
});

describe("housekeeping", () => {
  it("TP-46: only GET with the secret; TP-18: it removes the nonce of a closed request", async () => {
    for (const secret of ["", "wrong", `${process.env.CRON_SECRET}x`])
      expect((await housekeeping(secret)).status).toBe(401);
    for (const route of [housekeepingPost, housekeepingDelete])
      expect((await call(route, "/x", { method: "POST" })).status).toBe(405);

    // It expires on read, although no housekeeping ran.
    const read = await newRequest();
    await setRow(read.requestId, { expiresAt: sql`now() - interval '1 second'` });
    expect((await call(walletRoute, "/x", { params: { id: read.requestId } })).status).toBe(410);
    expect(await rowOf(read.requestId)).toMatchObject({ state: "EXPIRED", nonce: null });

    const unread = await newRequest();
    await setRow(unread.requestId, { expiresAt: sql`now() - interval '1 second'` });
    const closed = await newRequest();
    await setRow(closed.requestId, { state: "CANCELLED" });
    expect((await housekeeping()).status).toBe(200);
    expect(await rowOf(unread.requestId)).toMatchObject({ state: "EXPIRED", nonce: null });
    expect((await rowOf(closed.requestId)).nonce).toBeNull();
  });

  it("TP-45: the system verifier has no user and no key, and the site is forgotten after a day", async () => {
    const [system] = await db().select().from(verifiers).where(eq(verifiers.kind, "SYSTEM"));
    expect(await db().select().from(users).where(eq(users.verifierId, system!.id))).toEqual([]);
    expect(await db().select().from(verifierApiKeys).where(eq(verifierApiKeys.verifierId, system!.id))).toEqual([]);

    const res = await call(extCreateRoute, "/x", {
      origin: `chrome-extension://${TEST_EXTENSION_ID}`,
      body: {
        adapterId: "unsobered",
        siteOrigin: "https://unsobered.com",
        state: randomB64u43(),
        nonceHash: "a".repeat(64),
      },
    });
    const { requestId } = (await res.json()) as { requestId: string };
    await housekeeping();
    expect((await rowOf(requestId)).siteOrigin).toBe("https://unsobered.com");
    await setRow(requestId, { createdAt: sql`now() - interval '25 hours'` });
    await housekeeping();
    expect(await rowOf(requestId)).toMatchObject({ siteOrigin: null, clientState: null });
  });
});

describe("TP-30 sessions", () => {
  const me = (c: string) => call(meRoute, "/x", { cookie: c });

  it("every login gives a new token, and only its hash is stored", async () => {
    const [a, b] = [await signIn(ADMIN_EMAIL, adminPassword()), await signIn(ADMIN_EMAIL, adminPassword())];
    expect(a).not.toBe(b);
    const stored = JSON.stringify(await db().select().from(sessions));
    for (const c of [a, b]) expect(stored).not.toContain(c.split("=")[1]);
  });

  it.each([
    ["idle for 31 minutes", { lastSeenAt: sql`now() - interval '31 minutes'` }],
    ["older than 12 hours", { expiresAt: sql`now() - interval '1 second'` }],
  ])("a session %s is over and its row is deleted", async (_name, change) => {
    await db().delete(sessions);
    const c = await signIn(ADMIN_EMAIL, adminPassword());
    expect((await me(c)).status).toBe(200);
    await db().update(sessions).set(change);
    expect((await me(c)).status).toBe(401);
    expect(await db().select().from(sessions)).toEqual([]);
    cookie = await signIn(VERIFIER_EMAIL, verifierPassword());
    admin = await signIn(ADMIN_EMAIL, adminPassword());
  });

  it("an idle session of 29 minutes goes on", async () => {
    await db().update(sessions).set({ lastSeenAt: sql`now() - interval '29 minutes'` });
    expect((await me(admin)).status).toBe(200);
  });

  it("locks one account after 10 failures, and no other", async () => {
    const attempt = (email: string, password: string) =>
      call(loginRoute, "/x", { body: { email, password } });
    for (let i = 0; i < 10; i++)
      expect((await attempt(VERIFIER_EMAIL, "wrong-password-1")).status).toBe(401);
    expect((await attempt(VERIFIER_EMAIL, verifierPassword())).status).toBe(429);
    expect((await attempt(ADMIN_EMAIL, adminPassword())).status).toBe(204);
  });
});

describe("logs", () => {
  async function captured(work: () => Promise<unknown>): Promise<string> {
    let text = "";
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      text += String(chunk);
      return true;
    });
    try {
      await work();
    } finally {
      spy.mockRestore();
    }
    return text;
  }

  it("TP-21: a verification, also a refused one, logs no nonce, proof or credential", async () => {
    const issued = await student();
    const secrets: string[] = [];
    const text = await captured(async () => {
      const good = await newRequest();
      const proof = await present(issued, good);
      await post(good.requestId, proof);
      const bad = await newRequest();
      await post(bad.requestId, proof);
      secrets.push(good.nonce, bad.nonce);
      for (const part of [...proof.split("~"), ...issued.credential.split("~")])
        secrets.push(...part.split(".").filter((p) => p.length > 20));
    });
    expect(text).toContain("presentation_refused");
    expect(secrets.length).toBeGreaterThan(8);
    for (const s of secrets) expect(text.includes(s)).toBe(false);
  });

  it("removes sensitive fields by name, at every depth", async () => {
    const names = [
      ...["privateKey", "privateJwk", "email", "secret", "passphrase", "password", "nonce", "clientState", "offerCode", "token"],
      ...["credential", "presentation", "receipt", "jwt", "cookie", "authorization", "qrText", "pdf", "file"],
      ...["body", "proof", "claims", "fullName", "dob", "birthDate", "gender", "address"],
    ];
    const secret = randomB64u43();
    const fields = Object.fromEntries(names.map((n) => [n, secret]));
    const text = await captured(async () => {
      log.error("event", { ...fields, list: [{ deep: fields }], requestId: "visible" });
    });
    expect(text).not.toContain(secret);
    expect(JSON.parse(text)).toMatchObject({ event: "event", level: "error", requestId: "visible" });
    expect(redact({ a: [1, null, "x"] })).toEqual({ a: [1, null, "x"] });
  });

  it("TP-26: a rate limit key holds no IP address", async () => {
    vi.stubEnv("NODE_ENV", "production");
    resetEnv();
    try {
      for (const ip of ["203.0.113.7", "2001:db8::7"]) {
        const req = new Request("http://localhost:3000/x", { headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } });
        await rateLimitIp("request-get", req);
        expect(ipHash(req)).toMatch(/^[0-9a-f]{32}$/);
      }
    } finally {
      vi.unstubAllEnvs();
      resetEnv();
    }
    const keys = (await db().select().from(rateLimits)).map((k) => k.key);
    expect(new Set(keys).size).toBeGreaterThanOrEqual(2);
    for (const key of keys) expect(key).not.toMatch(/\d+\.\d+\.\d+\.\d+|:[0-9a-f]*::|203\.0|2001/i);
  });
});

describe("audit log", () => {
  it("TP-37: takes every known action and no other; a login writes LOGIN", async () => {
    const [found] = await db().execute<{ def: string }>(
      sql`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'audit_log_action_check' AND connamespace = 'platform'::regnamespace`,
    );
    const listed = [...found!.def.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
    expect(listed.sort()).toEqual([...PLATFORM_AUDIT_ACTIONS].sort());
    // Audit rows cannot be deleted, so these are never committed.
    const undo = new Error("undo");
    const inserted = db().transaction(async (tx) => {
      for (const action of PLATFORM_AUDIT_ACTIONS) await tx.insert(auditLog).values({ action });
      throw undo;
    });
    await expect(inserted).rejects.toBe(undo);
    await expect(db().insert(auditLog).values({ action: "OTHER" })).rejects.toThrow();
    const logins = async () => (await db().select().from(auditLog).where(eq(auditLog.action, "LOGIN"))).length;
    const before = await logins();
    await signIn(ADMIN_EMAIL, adminPassword());
    expect(await logins()).toBe(before + 1);
  });

  it("TP-28: approving and suspending a verifier each write one row", async () => {
    const [club] = await db().select().from(verifiers).where(eq(verifiers.domain, "campus-club.example"));
    const change = (route: typeof approveRoute) =>
      call(route, "/x", { cookie: admin, method: "POST", body: {}, params: { id: club!.id } });
    expect((await change(approveRoute)).ok).toBe(true);
    expect((await change(suspendRoute)).ok).toBe(true);
    const rows = await db().select().from(auditLog).where(eq(auditLog.target, club!.id));
    expect(rows.map((x) => x.action).sort()).toEqual(["VERIFIER_APPROVED", "VERIFIER_SUSPENDED"]);
    expect(rows.every((x) => x.actorId !== null)).toBe(true);
    await db().update(verifiers).set({ state: "PENDING_APPROVAL" }).where(eq(verifiers.id, club!.id));
  });

  it("TP-29: the demo reset needs demo mode, an admin and the text, three times an hour", async () => {
    const reset = (c: string, body: object = { confirm: "RESET DEMO" }) => call(resetRoute, "/x", { cookie: c, body });
    process.env.DEMO_MODE = "false";
    resetEnv();
    expect((await reset(admin)).status).toBe(404);
    process.env.DEMO_MODE = "true";
    resetEnv();
    expect((await reset("")).status).toBe(401);
    expect((await reset(cookie)).status).toBe(403);
    await db().delete(rateLimits);
    expect((await reset(admin, { confirm: "yes" })).status).toBe(400);
    await db().delete(rateLimits);
    const { requestId } = await newRequest();
    await db().delete(rateLimits);
    for (let i = 0; i < 3; i++) expect((await reset(admin)).status).toBe(204);
    expect((await reset(admin)).status).toBe(429);
    expect(await db().select().from(r).where(and(eq(r.id, requestId)))).toEqual([]);
  });
});

describe("S-17 the environment of a production server", () => {
  const load = (changes: Record<string, string>) => {
    for (const [name, value] of Object.entries(changes)) vi.stubEnv(name, value);
    resetEnv();
    try {
      return env();
    } finally {
      vi.unstubAllEnvs();
      resetEnv();
    }
  };
  it.each([
    ["mock data", { NODE_ENV: "production", NEXT_PUBLIC_API_MOCK: "true" }, "NEXT_PUBLIC_API_MOCK"],
    ["test hooks on Vercel", { VERCEL_ENV: "production", NEXT_PUBLIC_E2E_HOOKS: "true" }, "NEXT_PUBLIC_E2E_HOOKS"],
    ["test documents without demo mode", { DEMO_MODE: "false", NEXT_PUBLIC_DEMO_FIXTURES: "true" }, "NEXT_PUBLIC_DEMO_FIXTURES"],
    ["a short secret", { CRON_SECRET: "short-value" }, "CRON_SECRET"],
  ])("refuses %s, and names the variable without its value", (_name, changes, variable) => {
    expect(() => load(changes)).toThrow(variable);
    expect(() => load(changes)).not.toThrow(/short-value/);
  });
});

it("a cookie with another name or a damaged value is no session", async () => {
  const good = cookieFrom(await call(loginRoute, "/x", { body: { email: ADMIN_EMAIL, password: adminPassword() } }));
  for (const c of [good.replace("pp_platform_session", "pp_issuer_session"), `${good}x`, "pp_platform_session="])
    expect((await call(meRoute, "/x", { cookie: c })).status).toBe(401);
});
