/** TP-02 and TP-47: sign-up of organisations and of admins, and the domain check (F-07, DV-63, DV-64). */
import { MeResponse, VerifierSignupResponse } from "@proofpass/core/api/platform";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as adminVerifiers } from "@/app/api/v1/admin/verifiers/route";
import { POST as approve } from "@/app/api/v1/admin/verifiers/[id]/approve/route";
import { GET as me } from "@/app/api/v1/auth/me/route";
import { POST as adminSignup } from "@/app/api/v1/auth/signup/route";
import { POST as createRequest } from "@/app/api/v1/verifier/requests/route";
import { POST as signup } from "@/app/api/v1/verifiers/signup/route";
import { POST as verifyDomain } from "@/app/api/v1/verifiers/verify-domain/route";
import { db } from "@/db/client";
import { rateLimits, users, verifiers } from "@/db/schema";
import { env, resetEnv } from "@/env";
import { issuerPortals, partnerOrigin } from "@/server/portals";
import { SafeFetchError } from "@/server/safe-fetch";
import { normaliseDomain } from "@/server/verifier-signup";
import { ADMIN_EMAIL, adminPassword, call, closeDb, cookieFrom, errorCode, prepare, signIn } from "./helpers";

const net = vi.hoisted(() => ({ resolveTxt: vi.fn(), safeFetch: vi.fn() }));
vi.mock("node:dns/promises", () => ({
  Resolver: class {
    resolveTxt = net.resolveTxt;
  },
}));
vi.mock("@/server/safe-fetch", async (original) => ({
  ...(await original<typeof import("@/server/safe-fetch")>()),
  safeFetch: net.safeFetch,
}));

beforeAll(prepare);
afterAll(closeDb);
beforeEach(async () => {
  await db().delete(rateLimits);
  net.resolveTxt.mockReset().mockRejectedValue(new Error("ENOTFOUND"));
  net.safeFetch.mockReset().mockRejectedValue(new SafeFetchError("SAFE_FETCH_UNAVAILABLE"));
});

const password = "a long and unusual phrase";
const unique = () => crypto.randomUUID().slice(0, 8);
const register = (over: object = {}) => {
  const id = unique();
  const body = { orgName: "Unit Org", domain: `${id}.test.com`, email: `${id}@unit.test`, password };
  return call(signup, "/api/v1/verifiers/signup", { body: { ...body, ...over } });
};
const check = (cookie: string, method: string) =>
  call(verifyDomain, "/api/v1/verifiers/verify-domain", { cookie, body: { method } });
const whoIs = async (cookie: string) =>
  MeResponse.parse(await (await call(me, "/api/v1/auth/me", { cookie })).json());

describe("domain names", () => {
  it("lower case and punycode", () => {
    expect(normaliseDomain(" ACME.Com ")).toBe("acme.com");
    expect(normaliseDomain("b\u00fccher.example")).toBe("xn--bcher-kva.example");
  });
  it.each([
    "", "localhost", "app.localhost", "acme", "127.0.0.1", "127.1", "0x7f.1", "[::1]", "acme.com.",
    "https://acme.com", "acme.com/x", "acme.com:8443", "user@acme.com", "a b.com", "a..com",
    `${"a".repeat(64)}.com`, `${"a.".repeat(130)}com`,
  ])("refuses %s", (input) => expect(() => normaliseDomain(input)).toThrow());
});

describe("TP-02 an organisation signs up and proves its domain", () => {
  it("DNS: exact record, then the approval of an admin", async () => {
    const id = unique();
    const res = await register({ domain: `${id}.Test.com` });
    expect(res.status).toBe(201);
    const body = VerifierSignupResponse.parse(await res.json());
    expect(body.state).toBe("PENDING_DOMAIN");
    const cookie = cookieFrom(res);
    const { verifier, challenge } = await whoIs(cookie);
    expect(verifier).toMatchObject({ domain: `${id}.test.com`, state: "PENDING_DOMAIN" });
    expect(challenge).toEqual(body.challenge);

    // Nothing can be asked before the approval.
    const ask = () =>
      call(createRequest, "/x", { cookie, body: { policyId: "age-over-18", optionalClaims: [] } });
    expect(await errorCode(await ask())).toBe("VERIFIER_NOT_ACTIVE");

    for (const records of [[], [["proofpass-verify=other"]], [[`${challenge!.dnsValue}x`]]]) {
      net.resolveTxt.mockResolvedValue(records);
      const refused = await check(cookie, "DNS");
      expect([refused.status, await errorCode(refused)]).toEqual([422, "DOMAIN_CHALLENGE_NOT_FOUND"]);
    }
    // A long record comes in chunks.
    const value = challenge!.dnsValue;
    net.resolveTxt.mockResolvedValue([["other"], [value.slice(0, 9), value.slice(9)]]);
    const ok = await check(cookie, "DNS");
    expect(await ok.json()).toMatchObject({ state: "PENDING_APPROVAL" });
    expect(net.resolveTxt).toHaveBeenLastCalledWith(`_proofpass-challenge.${id}.test.com`);
    expect(await errorCode(await check(cookie, "DNS"))).toBe("INVALID_TRANSITION");
    expect(await errorCode(await ask())).toBe("VERIFIER_NOT_ACTIVE");

    const admin = await signIn(ADMIN_EMAIL, adminPassword());
    const params = { id: body.verifierId };
    expect((await call(approve, "/x", { method: "POST", cookie: admin, params })).status).toBe(200);
    expect((await whoIs(cookie)).verifier?.state).toBe("ACTIVE");
  });
  it("HTTP: the exact file, read with safeFetch only", async () => {
    const res = await register();
    const cookie = cookieFrom(res);
    const { challenge } = VerifierSignupResponse.parse(await res.json());
    const file = (status: number, text: string) =>
      net.safeFetch.mockResolvedValue({
        status,
        contentType: "text/plain",
        body: new TextEncoder().encode(text),
      });
    expect((await check(cookie, "HTTP")).status).toBe(422);
    file(200, "proofpass-verify=other");
    expect((await check(cookie, "HTTP")).status).toBe(422);
    file(404, challenge!.httpBody);
    expect((await check(cookie, "HTTP")).status).toBe(422);
    file(200, `${challenge!.httpBody}\n`);
    expect((await check(cookie, "HTTP")).status).toBe(200);
    const { origin } = new URL(challenge!.httpUrl);
    expect(net.safeFetch).toHaveBeenLastCalledWith(
      challenge!.httpUrl,
      expect.objectContaining({ allowedOrigin: origin, accept: "text/plain", maxBytes: 1024 }),
    );
  });
  it("one account per domain and per email, and nothing is left of a refused sign-up", async () => {
    const id = unique();
    const first = { domain: `${id}.test.com`, email: `${id}@unit.test` };
    expect((await register(first)).status).toBe(201);
    expect(await errorCode(await register({ domain: first.domain }))).toBe("ALREADY_EXISTS");
    const other = `${unique()}.test.com`;
    expect(await errorCode(await register({ email: first.email, domain: other }))).toBe("ALREADY_EXISTS");
    expect(await db().select().from(verifiers).where(eq(verifiers.domain, other))).toEqual([]);
  });
  it("needs a good password, a name, our origin, and allows five an hour", async () => {
    expect((await register({ password: "short" })).status).toBe(400);
    expect((await register({ password: "password1234" })).status).toBe(400);
    expect((await register({ orgName: "x" })).status).toBe(400);
    const foreign = await call(signup, "/x", { body: {}, origin: "https://evil.example" });
    expect(foreign.status).toBe(403);
    await db().delete(rateLimits);
    for (let i = 0; i < 5; i++) expect((await register()).status).toBe(201);
    expect((await register()).status).toBe(429);
  });
  it("an admin or a stranger cannot check a domain", async () => {
    expect((await call(verifyDomain, "/x", { body: { method: "DNS" } })).status).toBe(401);
    const admin = await signIn(ADMIN_EMAIL, adminPassword());
    expect((await check(admin, "DNS")).status).toBe(403);
  });
});

describe("DV-64 a sample domain in demo mode", () => {
  it("waits for approval at once, but never counts as verified", async () => {
    const res = await register({ domain: `${unique()}.example` });
    const body = VerifierSignupResponse.parse(await res.json());
    expect(body).toEqual({ verifierId: body.verifierId, state: "PENDING_APPROVAL" });
    const cookie = await signIn(ADMIN_EMAIL, adminPassword());
    const { items } = (await (await call(adminVerifiers, "/x", { cookie })).json()) as {
      items: { id: string; domainVerifiedAt: string | null }[];
    };
    expect(items.find((v) => v.id === body.verifierId)?.domainVerifiedAt).toBeNull();
  });
  it("needs the challenge like every other name outside demo mode", async () => {
    process.env.DEMO_MODE = "false";
    resetEnv();
    try {
      const res = await register({ domain: `${unique()}.example` });
      expect(VerifierSignupResponse.parse(await res.json()).state).toBe("PENDING_DOMAIN");
    } finally {
      process.env.DEMO_MODE = "true";
      resetEnv();
    }
  });
});

describe("TP-47 an admin signs up with the access code", () => {
  const code = () => process.env.ADMIN_SIGNUP_SECRET!;
  const join = (body: object) =>
    call(adminSignup, "/api/v1/auth/signup", { body: { password, accessCode: code(), ...body } });
  it("creates an admin that is signed in", async () => {
    const email = `${unique()}@unit.test`;
    const res = await join({ email });
    expect(res.status).toBe(204);
    expect(await whoIs(cookieFrom(res))).toEqual({ email, role: "ADMIN" });
    expect(await errorCode(await join({ email }))).toBe("ALREADY_EXISTS");
  });
  it("a wrong code creates nothing and tells nothing about accounts", async () => {
    const email = `${unique()}@unit.test`;
    const answers = [];
    for (const e of [email, ADMIN_EMAIL])
      answers.push(await (await join({ email: e, accessCode: `${code()}x` })).text());
    expect(answers[0]).toBe(answers[1]);
    expect(answers[0]).toContain("FORBIDDEN");
    expect(await db().select().from(users).where(eq(users.email, email))).toEqual([]);
  });
  it("is closed without a code in the environment", async () => {
    const value = code();
    delete process.env.ADMIN_SIGNUP_SECRET;
    resetEnv();
    try {
      const res = await join({ email: `${unique()}@unit.test`, accessCode: "undefined" });
      expect(res.status).toBe(403);
    } finally {
      process.env.ADMIN_SIGNUP_SECRET = value;
      resetEnv();
    }
  });
});

describe("DV-63 addresses of the other apps", () => {
  const BRIDGE = "https://bridge.unit.test";
  const COLLEGE = "https://college.unit.test";
  const withEnv = (vars: Record<string, string>, run: () => void) => {
    const old = Object.keys(vars).map((name) => [name, process.env[name]] as const);
    Object.assign(process.env, vars);
    resetEnv();
    try {
      run();
    } finally {
      for (const [name, value] of old)
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      resetEnv();
    }
  };
  it("the college comes first and the bridge last, whatever the order in the environment", () =>
    withEnv(
      {
        ISSUER_ORIGINS: `${BRIDGE} ${COLLEGE}`,
        NEXT_PUBLIC_BRIDGE_ORIGIN: BRIDGE,
        PARTNER_ORIGIN: "https://cinema.unit.test",
      },
      () => {
        expect(issuerPortals().map((p) => [p.kind, p.origin])).toEqual([
          ["COLLEGE", COLLEGE],
          ["BRIDGE", BRIDGE],
        ]);
        expect(partnerOrigin()).toBe("https://cinema.unit.test");
      },
    ));
  it("does not start on Vercel with a local address", () => {
    const live = {
      VERCEL_ENV: "production",
      PLATFORM_ORIGIN: "https://platform.unit.test",
      NEXT_PUBLIC_PLATFORM_ORIGIN: "https://platform.unit.test",
      ISSUER_ORIGINS: COLLEGE,
    };
    withEnv(live, () => expect(() => env()).not.toThrow());
    for (const local of ["http://localhost:3001", "https://localhost:3001", "http://college.unit.test"])
      withEnv({ ...live, ISSUER_ORIGINS: `${COLLEGE} ${local}` }, () =>
        expect(() => env()).toThrow(/ISSUER_ORIGINS: must be a public https origin/),
      );
    withEnv({ ...live, PARTNER_ORIGIN: "http://localhost:3002" }, () =>
      expect(() => env()).toThrow(/PARTNER_ORIGIN/),
    );
  });
});
