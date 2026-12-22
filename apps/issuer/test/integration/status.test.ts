import { getStatus, type JWK } from "@proofpass/core";
import { verifyStatusListToken } from "@proofpass/core/status/token";
import type { CredentialStatusResponse } from "@proofpass/core/api/issuer";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as statusRoute } from "@/app/api/v1/credentials/[id]/status/route";
import { POST as resetRoute } from "@/app/api/v1/internal/demo/reset/route";
import { GET as listRoute } from "@/app/status/[listId]/route";
import { db } from "@/db/client";
import { auditLog, credentials, statusLists } from "@/db/schema";
import { listPublicKeys } from "@/server/keys";
import { adminCookie, clearRateLimits, issue, newOffer } from "./flows";
import { call, closeDb, errorCode, prepare } from "./helpers";

let cookie: string;
beforeAll(async () => {
  await prepare();
  cookie = await adminCookie();
});
beforeEach(clearRateLimits);
afterAll(closeDb);

const change = (id: string, body: object) =>
  call(statusRoute, "/x", { cookie, body, params: { id } });

/** Fetches the served token and checks it as the platform does. */
async function served(idx: number) {
  const [list] = await db().select().from(statusLists);
  const res = await call(listRoute, "/x", { params: { listId: list!.id } });
  expect(res.headers.get("content-type")).toBe("application/statuslist+jwt");
  expect(res.headers.get("cache-control")).toBe("public, max-age=60");
  // The hosting edge must not serve the list from before a revocation.
  expect(res.headers.get("vercel-cdn-cache-control")).toBe("no-store");
  const keys = await listPublicKeys(["ACTIVE"]);
  const r = await verifyStatusListToken(await res.text(), {
    uri: list!.uri,
    now: Math.floor(Date.now() / 1000),
    resolveKey: async (kid): Promise<JWK | null> => keys.find((k) => k.kid === kid)?.publicJwk ?? null,
  });
  if (!r.ok) throw new Error(r.code);
  return { value: getStatus(r.bytes, idx), version: list!.version, exp: r.exp };
}

describe("TI-07 status changes", () => {
  it("suspend sets 2, reinstate 0, revoke 1; each raises the version", async () => {
    const { offer } = await issue(cookie);
    const id = offer.credentialId;
    const [row] = await db().select().from(credentials).where(eq(credentials.id, id));
    const start = await served(row!.statusIdx);
    expect(start.value).toBe(0);

    const steps = [
      [{ action: "SUSPEND" }, "SUSPENDED", 2],
      [{ action: "REINSTATE" }, "ISSUED", 0],
      [{ action: "REVOKE", reason: "ISSUED_IN_ERROR" }, "REVOKED", 1],
    ] as const;
    let version = start.version;
    for (const [body, state, value] of steps) {
      const res = await change(id, body);
      expect(res.status).toBe(200);
      version++;
      expect(await res.json()).toEqual({
        state,
        statusListVersion: version,
        anchorTx: null,
      } satisfies CredentialStatusResponse);
      expect(await served(row!.statusIdx)).toMatchObject({ value, version });
    }

    // REVOKED is permanent, and a refused change leaves the list alone.
    for (const body of [{ action: "SUSPEND" }, { action: "REINSTATE" }, { action: "REVOKE", reason: "OTHER" }]) {
      const res = await change(id, body);
      expect(res.status).toBe(409);
      expect(await errorCode(res)).toBe("INVALID_TRANSITION");
    }
    expect((await served(row!.statusIdx)).version).toBe(version);

    const actions = await db()
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.target, id));
    expect(actions.map((a) => a.action).sort()).toEqual([
      "CREDENTIAL_REINSTATED",
      "CREDENTIAL_REVOKED",
      "CREDENTIAL_SUSPENDED",
    ]);
  });

  it("refuses an offered credential, a reinstate of an active one, and a revoke without a reason", async () => {
    const offered = await newOffer(cookie);
    expect((await change(offered.credentialId, { action: "REVOKE", reason: "OTHER" })).status).toBe(409);
    const { offer } = await issue(cookie);
    expect((await change(offer.credentialId, { action: "REINSTATE" })).status).toBe(409);
    expect((await change(offer.credentialId, { action: "REVOKE" })).status).toBe(400);
  });

  it("keeps parallel changes on the same list", async () => {
    const issued = await Promise.all([issue(cookie), issue(cookie), issue(cookie)]);
    const ids = issued.map((i) => i.offer.credentialId);
    await Promise.all(ids.map((id) => change(id, { action: "REVOKE", reason: "OTHER" })));
    const rows = await db().select().from(credentials).where(inArray(credentials.id, ids));
    for (const row of rows) expect((await served(row.statusIdx)).value).toBe(1);
  });

  it("re-signs a token that is about to expire, with the same version", async () => {
    const before = await served(0);
    await db().update(statusLists).set({ tokenExp: sql`now() + interval '30 minutes'` });
    const after = await served(0);
    expect(after.version).toBe(before.version);
    const [list] = await db().select().from(statusLists);
    expect(list!.tokenExp.getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
  });
});

describe("demo reset", () => {
  it("needs a session and the confirm text, then clears credentials and the list", async () => {
    const { offer } = await issue(cookie);
    await change(offer.credentialId, { action: "REVOKE", reason: "OTHER" });
    const [row] = await db().select().from(credentials).where(eq(credentials.id, offer.credentialId));
    const { statusIdx } = row!;
    const before = await served(statusIdx);
    const reset = (body: object, c?: string) => call(resetRoute, "/x", { body, cookie: c });
    expect((await reset({ confirm: "RESET DEMO" })).status).toBe(401);
    expect((await reset({ confirm: "yes" }, cookie)).status).toBe(400);
    expect((await reset({ confirm: "RESET DEMO" }, cookie)).status).toBe(204);
    expect(await served(statusIdx)).toMatchObject({ value: 0, version: before.version + 1 });
    expect(await db().select().from(credentials)).toHaveLength(0);
  });
});
