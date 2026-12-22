/** Rules around issuance: sessions, keys, expired offers, logs and the audit trail. */
import { generateP256, ISSUER_AUDIT_ACTIONS, randomB64u43, thumbprint } from "@proofpass/core";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as metadataRoute } from "@/app/.well-known/jwt-vc-issuer/route";
import { POST as loginRoute } from "@/app/api/v1/auth/login/route";
import { GET as meRoute } from "@/app/api/v1/auth/me/route";
import { POST as statusRoute } from "@/app/api/v1/credentials/[id]/status/route";
import { POST as resetRoute } from "@/app/api/v1/internal/demo/reset/route";
import { POST as nonceRoute } from "@/app/api/v1/offers/[offerId]/nonce/route";
import { POST as redeemRoute } from "@/app/api/v1/offers/[offerId]/redeem/route";
import { db } from "@/db/client";
import { auditLog, credentials, offers, sessions, signingKeys } from "@/db/schema";
import { env, resetEnv } from "@/env";
import { log } from "@/server/log";
import { adminCookie, clearRateLimits, issue, newOffer, nonceFor, walletCall } from "./flows";
import { ADMIN_EMAIL, adminPassword, call, closeDb, errorCode, ISSUER, prepare } from "./helpers";

let cookie: string;
beforeAll(async () => {
  await prepare();
  cookie = await adminCookie();
});
beforeEach(clearRateLimits);
afterAll(closeDb);

describe("TP-30 sessions (issuer)", () => {
  const me = (c: string) => call(meRoute, "/x", { cookie: c });

  it("every login gives a new token, and only its hash is stored", async () => {
    const [a, b] = [await adminCookie(), await adminCookie()];
    expect(a).not.toBe(b);
    const stored = JSON.stringify(await db().select().from(sessions));
    for (const c of [a, b]) expect(stored).not.toContain(c.split("=")[1]);
  });

  it.each([
    ["idle for 31 minutes", { lastSeenAt: sql`now() - interval '31 minutes'` }],
    ["older than 12 hours", { expiresAt: sql`now() - interval '1 second'` }],
  ])("a session %s is over and its row is deleted", async (_name, change) => {
    await db().delete(sessions);
    const c = await adminCookie();
    expect((await me(c)).status).toBe(200);
    await db().update(sessions).set(change);
    expect((await me(c)).status).toBe(401);
    expect(await db().select().from(sessions)).toEqual([]);
    cookie = await adminCookie();
  });

  it("the 11th attempt after 10 failures is refused, also with the right password", async () => {
    const attempt = (password: string) =>
      call(loginRoute, "/x", { body: { email: ADMIN_EMAIL, password } });
    for (let i = 0; i < 10; i++) expect((await attempt("wrong-password-1")).status).toBe(401);
    expect((await attempt(adminPassword())).status).toBe(429);
  });
});

it("TI-09: the metadata lists ACTIVE and RETIRED keys, and no other", async () => {
  const add = async (state: "PENDING" | "RETIRED" | "COMPROMISED") => {
    const { publicJwk } = await generateP256();
    const kid = await thumbprint(publicJwk);
    await db().insert(signingKeys).values({ kid, publicJwk, privateJwkEncrypted: "unused", state });
    return kid;
  };
  const [current] = await db().select().from(signingKeys).where(eq(signingKeys.isCurrent, true));
  const added = { pending: await add("PENDING"), retired: await add("RETIRED"), bad: await add("COMPROMISED") };
  try {
    const res = await metadataRoute(new Request(`${ISSUER}/.well-known/jwt-vc-issuer`));
    const text = await res.text();
    const { jwks } = JSON.parse(text) as { jwks: { keys: Record<string, string>[] } };
    expect(jwks.keys.map((k) => k.kid).sort()).toEqual([current!.kid, added.retired].sort());
    for (const key of jwks.keys)
      expect(Object.keys(key).sort()).toEqual(["alg", "crv", "kid", "kty", "use", "x", "y"]);
    expect(text).not.toMatch(/unused|private/i);
  } finally {
    for (const kid of Object.values(added)) await db().delete(signingKeys).where(eq(signingKeys.kid, kid));
  }
});

it("TI-05: an expired offer answers 410 on nonce and on redeem", async () => {
  const expire = (id: string) =>
    db().update(offers).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(offers.id, id));
  const first = await newOffer(cookie);
  await expire(first.offerId);
  const nonce = await walletCall(nonceRoute, first);
  expect([nonce.status, await errorCode(nonce)]).toEqual([410, "OFFER_EXPIRED"]);

  // It expires between the nonce and the redeem.
  const second = await newOffer(cookie);
  await nonceFor(second);
  await expire(second.offerId);
  const redeem = await walletCall(redeemRoute, second, { proof: "a.b.c" });
  expect([redeem.status, await errorCode(redeem)]).toEqual([410, "OFFER_EXPIRED"]);
  const [row] = await db().select().from(credentials).where(eq(credentials.id, second.credentialId));
  expect(row!.state).not.toBe("ISSUED");
  expect(row!.holderThumbprint).toBeNull();
});

describe("audit log", () => {
  it("TI-23: takes every known action and no other; a login writes LOGIN", async () => {
    const [found] = await db().execute<{ def: string }>(
      sql`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'audit_log_action_check'`,
    );
    const listed = [...found!.def.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
    expect(listed.sort()).toEqual([...ISSUER_AUDIT_ACTIONS].sort());
    // Audit rows cannot be deleted, so these are never committed.
    const undo = new Error("undo");
    const inserted = db().transaction(async (tx) => {
      for (const action of ISSUER_AUDIT_ACTIONS) await tx.insert(auditLog).values({ action });
      throw undo;
    });
    await expect(inserted).rejects.toBe(undo);
    await expect(db().insert(auditLog).values({ action: "OTHER" })).rejects.toThrow();
    const logins = async () => (await db().select().from(auditLog).where(eq(auditLog.action, "LOGIN"))).length;
    const before = await logins();
    await adminCookie();
    expect(await logins()).toBe(before + 1);
  });

  it("TI-15: every change writes one row, without a name, claim or secret", async () => {
    // The role of the app cannot delete or change audit rows.
    await expect(db().delete(auditLog)).rejects.toThrow();
    await expect(db().update(auditLog).set({ action: "LOGIN" })).rejects.toThrow();
    const before = new Set((await db().select().from(auditLog)).map((r) => r.id));
    const { offer, credential } = await issue(cookie);
    const change = async (body: object) =>
      expect((await call(statusRoute, "/x", { cookie, body, params: { id: offer.credentialId } })).status).toBe(200);
    await change({ action: "SUSPEND" });
    await change({ action: "REINSTATE" });
    await change({ action: "REVOKE", reason: "OTHER" });
    expect((await call(resetRoute, "/x", { cookie, body: { confirm: "RESET DEMO" } })).status).toBe(204);

    const rows = (await db().select().from(auditLog)).filter((r) => !before.has(r.id));
    const count = (action: string) => rows.filter((r) => r.action === action).length;
    for (const action of [
      ...["OFFER_CREATED", "CREDENTIAL_SUSPENDED", "CREDENTIAL_REINSTATED"],
      ...["CREDENTIAL_REVOKED", "DEMO_RESET"],
    ])
      expect([action, count(action)]).toEqual([action, 1]);
    const text = JSON.stringify(rows);
    expect(text).not.toMatch(/Demo Student|DEMO-001|Computer Engineering|2025-26|ageOver|birth/i);
    for (const secret of [offer.code, credential, ...credential.split("~").filter((p) => p.length > 20)])
      expect(text.includes(secret)).toBe(false);
  });
});

describe("S-17, S-28 the environment", () => {
  it.each([
    ["mock data in production", { NODE_ENV: "production", NEXT_PUBLIC_API_MOCK: "true" }, "NEXT_PUBLIC_API_MOCK"],
    ["the Aadhaar test key without demo mode", { DEMO_MODE: "false", AADHAAR_TRUST_TEST_KEY: "true" }, "AADHAAR_TRUST_TEST_KEY"],
    ["the demo board without demo mode", { DEMO_MODE: "false", MARKSHEET_TRUST_DEMO_CA: "true" }, "MARKSHEET_TRUST_DEMO_CA"],
    ["a bridge without a nonce secret", { ISSUER_KIND: "BRIDGE", BRIDGE_NONCE_SECRET: "" }, "BRIDGE_NONCE_SECRET"],
  ])("refuses %s", (_name, changes, variable) => {
    for (const [name, value] of Object.entries(changes)) vi.stubEnv(name, value);
    resetEnv();
    try {
      expect(() => env()).toThrow(variable);
    } finally {
      vi.unstubAllEnvs();
      resetEnv();
    }
  });
});

it("logs of an issuance hold no code, nonce, proof or credential, and fields are redacted by name", async () => {
  let text = "";
  const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    text += String(chunk);
    return true;
  });
  const secret = randomB64u43();
  let issued: Awaited<ReturnType<typeof issue>>;
  try {
    issued = await issue(cookie);
    await walletCall(redeemRoute, issued.offer, { proof: secret });
    log.error("event", {
      ...{ password: secret, offerCode: secret, cNonce: secret, credential: secret, qrText: secret },
      ...{ pdf: secret, fullName: secret, birthDate: secret, nested: [{ privateJwk: secret }] },
      requestId: "visible",
    });
  } finally {
    spy.mockRestore();
  }
  expect(text).toContain("visible");
  for (const s of [secret, issued.offer.code, ...issued.credential.split("~").filter((p) => p.length > 20)])
    expect(text.includes(s)).toBe(false);
});
