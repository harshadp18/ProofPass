/** TI-36: encrypted wallets on the server (DV-80). The server never sees a key, so random bytes do. */
import { createHash, randomBytes } from "node:crypto";
import { randomB64u, randomB64u43 } from "@proofpass/core";
import type { VaultResponse } from "@proofpass/core/api/vault";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as meRoute } from "@/app/api/v1/auth/me/route";
import { POST as loginRoute } from "@/app/api/v1/vault/login/route";
import { POST as logoutRoute } from "@/app/api/v1/vault/logout/route";
import { POST as paramsRoute } from "@/app/api/v1/vault/params/route";
import { POST as rekeyRoute } from "@/app/api/v1/vault/rekey/route";
import { DELETE as deleteRoute, GET as getRoute, PUT as putRoute } from "@/app/api/v1/vault/route";
import { POST as signupRoute } from "@/app/api/v1/vault/signup/route";
import { db } from "@/db/client";
import {
  auditLog,
  holderSessions as sessions,
  holderVaultHistory as history,
  holderVaults as vaults,
  rateLimits,
} from "@/db/schema";
import { env, resetEnv } from "@/env";
import { resetDemo } from "@/server/demo";
import { housekeeping } from "@/server/housekeeping";
import { call, closeDb, cookieFrom, errorCode, prepare } from "./helpers";

beforeAll(prepare);
beforeEach(async () => void (await db().delete(rateLimits)));
afterAll(closeDb);

const box = (size = 4112) => ({ iv: randomB64u(12), ct: randomBytes(size).toString("base64url") });
const wrapped = () => ({ iv: randomB64u(12), ct: randomB64u(48) });
const newName = () => `u${crypto.randomUUID().slice(0, 12)}`;
const account = (username = newName()) => ({
  username,
  suite: 1,
  salt: randomB64u(16),
  authKey: randomB64u43(),
  vaultId: crypto.randomUUID() as string,
  keyEpoch: 1,
  wrapped: wrapped(),
  box: box(),
});
type Account = ReturnType<typeof account>;

const signup = (a: unknown, headers?: Record<string, string>) =>
  call(signupRoute, "/api/v1/vault/signup", { body: a, headers });
const login = (username: string, authKey: string, headers?: Record<string, string>) =>
  call(loginRoute, "/api/v1/vault/login", { body: { username, authKey }, headers });
const params = (username: string) => call(paramsRoute, "/api/v1/vault/params", { body: { username } });
const get = (cookie?: string, headers?: Record<string, string>) =>
  call(getRoute, "/api/v1/vault", { cookie, headers });
const put = (cookie: string | undefined, baseVersion: number, b: unknown = box()) =>
  call(putRoute, "/api/v1/vault", { method: "PUT", cookie, body: { baseVersion, box: b } });
const rekey = (cookie: string, currentAuthKey: string, change: Record<string, unknown> = {}) => {
  const next = { suite: 1, salt: randomB64u(16), authKey: randomB64u43(), keyEpoch: 2, wrapped: wrapped() };
  const body = { currentAuthKey, ...next, ...change };
  return call(rekeyRoute, "/api/v1/vault/rekey", { cookie, body }).then((res) => ({ res, body }));
};
const remove = (cookie: string, authKey: string) =>
  call(deleteRoute, "/api/v1/vault", { method: "DELETE", cookie, body: { authKey } });
async function created(): Promise<{ a: Account; cookie: string }> {
  const a = account();
  const res = await signup(a);
  expect(res.status).toBe(201);
  // The limit of sign-ups has its own test.
  await db().delete(rateLimits);
  return { a, cookie: cookieFrom(res) };
}
const rowOf = async (a: Account) =>
  (await db().select().from(vaults).where(eq(vaults.vaultId, a.vaultId)))[0];
/** From another address, as Vercel reports it. The environment is read again for that. */
async function withEnv<T>(changes: Record<string, string>, work: () => Promise<T>): Promise<T> {
  for (const [k, v] of Object.entries(changes)) vi.stubEnv(k, v);
  resetEnv();
  try {
    return await work();
  } finally {
    vi.unstubAllEnvs();
    resetEnv();
  }
}
const from = (ip: string) => ({ "x-forwarded-for": ip });

describe("a second device", () => {
  it("gets with the same keys exactly what the first one stored", async () => {
    const { a } = await created();
    expect(await (await params(a.username)).json()).toEqual({ suite: 1, salt: a.salt });
    const res = await login(a.username, a.authKey);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { vaultId, salt, wrapped, box } = a;
    const vault = { vaultId, suite: 1, salt, keyEpoch: 1, wrapped, version: 1, box };
    expect(await res.json()).toEqual(vault);
    expect(await (await get(cookieFrom(res))).json()).toEqual(vault);
  });

  it("gets 304 while nothing changed, and the vault after a change", async () => {
    const { cookie } = await created();
    const first = await get(cookie);
    expect(first.headers.get("etag")).toBe('"1"');
    for (const tag of ['"1"', 'W/"1"', "1"]) {
      const res = await get(cookie, { "if-none-match": tag });
      expect([res.status, await res.text()]).toEqual([304, ""]);
    }
    const next = box();
    expect(await (await put(cookie, 1, next)).json()).toEqual({ version: 2 });
    const res = await get(cookie, { "if-none-match": '"1"' });
    expect(res.status).toBe(200);
    expect((await res.json()) as VaultResponse).toMatchObject({ version: 2, box: next });
  });
});

describe("usernames", () => {
  it("does not show whether a name exists", async () => {
    const { a } = await created();
    const unknown = newName();
    const [one, two] = [await (await params(unknown)).json(), await (await params(unknown)).json()];
    expect(one).toEqual(two);
    expect(one).toEqual({ suite: 1, salt: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) });
    expect((await (await params(newName())).json()).salt).not.toBe(one.salt);

    const answers = [await login(a.username, randomB64u43()), await login(unknown, randomB64u43())];
    const seen = await Promise.all(
      answers.map(async (r) => ({ s: r.status, h: [...r.headers].sort(), b: await r.text() })),
    );
    expect(seen[0]).toEqual(seen[1]);
    expect(seen[0]!.s).toBe(401);
    expect(seen[0]!.b).toContain("INVALID_CREDENTIALS");
  });

  it("is taken once, also when two devices ask at the same moment", async () => {
    const name = newName();
    const results = await Promise.all([signup(account(name)), signup(account(name))]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await errorCode(results.find((r) => r.status === 409)!)).toBe("ALREADY_EXISTS");
    const other = account();
    const [row] = await db().select().from(vaults).limit(1);
    expect((await signup({ ...other, vaultId: row!.vaultId })).status).toBe(409);
  });

  it.each(["Alex.P", "@alex", " alex", "ａｌｅｘ", "zq", "student001@demo.proofpass"])(
    "refuses %j, which is not in the normal form",
    async (name) => {
      const before = await db().$count(vaults);
      for (const res of [await signup(account(name)), await login(name, randomB64u43()), await params(name)]) {
        expect(res.status).toBe(400);
        expect(await res.text()).not.toContain(name.trim());
      }
      expect(await db().$count(vaults)).toBe(before);
    },
  );
});

describe("writing", () => {
  it("accepts exactly one of many writes with the same base", async () => {
    const { a, cookie } = await created();
    const boxes = Array.from({ length: 6 }, () => box());
    const results = await Promise.all(boxes.map((b) => put(cookie, 1, b)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    for (const r of results.filter((r) => r.status !== 200))
      expect([r.status, await errorCode(r)]).toEqual([409, "VERSION_CONFLICT"]);
    const winner = boxes[results.findIndex((r) => r.status === 200)]!;
    expect(await rowOf(a)).toMatchObject({ version: 2, iv: winner.iv, ciphertext: winner.ct });
    // A lost write leaves no trace in the history either.
    const kept = await db().select().from(history).where(eq(history.vaultId, a.vaultId));
    expect(kept.map((h) => [h.version, h.ciphertext])).toEqual([[1, a.box.ct]]);
  });

  it("refuses an old and a future base", async () => {
    const { a, cookie } = await created();
    await put(cookie, 1);
    for (const base of [1, 3]) expect((await put(cookie, base)).status).toBe(409);
    expect((await rowOf(a))!.version).toBe(2);
  });

  it("keeps the last five versions", async () => {
    const { a, cookie } = await created();
    for (let v = 1; v <= 8; v++) expect((await put(cookie, v)).status).toBe(200);
    const kept = await db().select({ v: history.version }).from(history).where(eq(history.vaultId, a.vaultId));
    expect(kept.map((h) => h.v).sort()).toEqual([4, 5, 6, 7, 8]);
  });

  it("changes only the vault of the session", async () => {
    const [one, two] = [await created(), await created()];
    await put(one.cookie, 1);
    expect(await rowOf(two.a)).toMatchObject({ version: 1, ciphertext: two.a.box.ct });
  });
});

describe("body limits", () => {
  it("takes 2 MiB of ciphertext, and only on the two routes for a vault", async () => {
    const { cookie } = await created();
    const full = box(2 * 1024 * 1024);
    expect((await put(cookie, 1, full)).status).toBe(200);
    expect((await signup({ ...account(), box: full })).status).toBe(201);
    expect(((await (await get(cookie)).json()) as VaultResponse).box.ct).toBe(full.ct);

    expect((await put(cookie, 2, box(2 * 1024 * 1024 + 1))).status).toBe(400);
    const huge = box(3 * 1024 * 1024);
    for (const res of [await put(cookie, 2, huge), await signup({ ...account(), box: huge })])
      expect([res.status, await errorCode(res)]).toEqual([413, "PAYLOAD_TOO_LARGE"]);
    const pad = "x".repeat(65 * 1024);
    for (const [route, method] of [
      [paramsRoute, "POST"],
      [loginRoute, "POST"],
      [rekeyRoute, "POST"],
      [deleteRoute, "DELETE"],
    ] as const)
      expect((await call(route, "/x", { method, cookie, body: { pad } })).status).toBe(413);
  });

  it("does not read a body without a session", async () => {
    const res = await put(undefined, 1, box(3 * 1024 * 1024));
    expect(res.status).toBe(401);
  });
});

describe("session", () => {
  it("has a cookie for the vault routes only", async () => {
    const res = await signup(account());
    expect(res.headers.get("set-cookie")).toMatch(
      /^pp_vault=[\w-]{43}; HttpOnly; SameSite=Strict; Path=\/api\/v1\/vault; Max-Age=3600$/,
    );
    const secure = await withEnv({ SESSION_COOKIE_SECURE: "true" }, () => signup(account()));
    expect(secure.headers.get("set-cookie")).toMatch(
      /^__Secure-pp_vault=[\w-]{43}; HttpOnly; Secure; SameSite=Strict; Path=\/api\/v1\/vault; Max-Age=3600$/,
    );
    // It opens nothing else, also under the name of the other session.
    const token = cookieFrom(res).split("=")[1];
    for (const name of ["pp_vault", "pp_platform_session"])
      expect((await call(meRoute, "/x", { cookie: `${name}=${token}` })).status).toBe(401);
  });

  it("ends by logout and by time", async () => {
    const { a, cookie } = await created();
    const second = cookieFrom(await login(a.username, a.authKey));
    const out = await call(logoutRoute, "/x", { method: "POST", cookie });
    expect(out.status).toBe(204);
    expect(out.headers.get("set-cookie")).toMatch(/^pp_vault=; .*Path=\/api\/v1\/vault; Max-Age=0$/);
    expect((await get(cookie)).status).toBe(401);
    expect((await get(second)).status).toBe(200);
    expect((await call(logoutRoute, "/x", { method: "POST" })).status).toBe(204);

    await db().update(sessions).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(sessions.vaultId, a.vaultId));
    for (const res of [await get(second), await put(second, 1), await remove(second, a.authKey)])
      expect([res.status, await errorCode(res)]).toEqual([401, "UNAUTHENTICATED"]);
    await housekeeping();
    expect(await db().select().from(sessions).where(eq(sessions.vaultId, a.vaultId))).toEqual([]);
    expect(await rowOf(a)).toBeDefined();
  });

  it("is renewed by every call that works, and ends after 12 hours", async () => {
    const { a, cookie } = await created();
    const session = async () =>
      (
        await db()
          .select({
            left: sql<number>`extract(epoch from ${sessions.expiresAt} - now())::int`,
            age: sql<number>`extract(epoch from now() - ${sessions.createdAt})::int`,
          })
          .from(sessions)
          .where(eq(sessions.vaultId, a.vaultId))
      )[0]!;
    const set = (createdMinutes: number, leftMinutes: number) =>
      db()
        .update(sessions)
        .set({
          createdAt: sql`now() - make_interval(mins => ${createdMinutes})`,
          expiresAt: sql`now() + make_interval(mins => ${leftMinutes})`,
        })
        .where(eq(sessions.vaultId, a.vaultId));
    const maxAge = (res: Response) => Number(/Max-Age=(\d+)/.exec(res.headers.get("set-cookie") ?? "")?.[1] ?? -1);

    let version = 1;
    const calls = [
      () => get(cookie),
      () => get(cookie, { "if-none-match": String(version) }),
      () => put(cookie, version++),
      () => rekey(cookie, a.authKey).then((r) => r.res),
    ];
    for (const work of calls) {
      await set(50, 10);
      const res = await work();
      expect(res.status).toBeLessThan(400);
      expect(res.headers.get("set-cookie")).toMatch(/^pp_vault=[\w-]{43}; HttpOnly; SameSite=Strict; Path=\/api\/v1\/vault;/);
      expect(cookieFrom(res)).toBe(cookie);
      expect(maxAge(res)).toBeGreaterThan(3590);
      expect((await session()).left).toBeGreaterThan(3590);
    }
    // A call that fails renews nothing.
    await set(50, 10);
    const failed = await put(cookie, 99);
    expect([failed.status, maxAge(failed)]).toEqual([409, -1]);
    expect((await session()).left).toBeLessThanOrEqual(600);
    // Half an hour before the end only that half hour is left.
    await set(11 * 60 + 30, 20);
    expect(maxAge(await get(cookie))).toBeLessThanOrEqual(1800);
    expect((await session()).left).toBeGreaterThan(1790);
    expect((await session()).left).toBeLessThanOrEqual(1800);
    await set(12 * 60, 0);
    expect((await get(cookie)).status).toBe(401);
  });

  it("is refused when the wallet means another vault", async () => {
    const [one, two] = [await created(), await created()];
    const wrong = { "x-vault-id": two.a.vaultId };
    const right = { "x-vault-id": one.a.vaultId };
    const write = (headers: Record<string, string>) =>
      call(putRoute, "/x", { method: "PUT", cookie: one.cookie, headers, body: { baseVersion: 1, box: box() } });
    expect((await write(wrong)).status).toBe(401);
    expect((await get(one.cookie, { ...wrong, "if-none-match": "1" })).status).toBe(401);
    expect((await rowOf(one.a))!.version).toBe(1);
    expect((await write(right)).status).toBe(200);
    expect((await get(one.cookie, right)).status).toBe(200);
  });

  it("is refused for another origin", async () => {
    const { a, cookie } = await created();
    for (const origin of [null, "https://evil.example"]) {
      const opts = { origin, cookie };
      for (const res of [
        await call(signupRoute, "/x", { ...opts, body: account() }),
        await call(loginRoute, "/x", { ...opts, body: { username: a.username, authKey: a.authKey } }),
        await call(putRoute, "/x", { ...opts, method: "PUT", body: { baseVersion: 1, box: box() } }),
        await call(deleteRoute, "/x", { ...opts, method: "DELETE", body: { authKey: a.authKey } }),
        await call(logoutRoute, "/x", { ...opts, method: "POST" }),
      ])
        expect(res.status).toBe(403);
    }
    expect((await rowOf(a))!.version).toBe(1);
  });
});

describe("a new passphrase", () => {
  it("ends every other session and leaves the vault as it is", async () => {
    const { a, cookie } = await created();
    const other = cookieFrom(await login(a.username, a.authKey));
    const { res, body } = await rekey(cookie, a.authKey);
    expect(await res.json()).toEqual({ keyEpoch: 2 });
    expect((await get(other)).status).toBe(401);
    const vault = (await (await get(cookie)).json()) as VaultResponse;
    expect(vault).toMatchObject({ keyEpoch: 2, salt: body.salt, wrapped: body.wrapped, version: 1, box: a.box });
    expect((await login(a.username, a.authKey)).status).toBe(401);
    expect((await login(a.username, body.authKey)).status).toBe(200);
    expect((await (await params(a.username)).json()).salt).toBe(body.salt);
  });

  it("needs the present one and the next epoch", async () => {
    const { a, cookie } = await created();
    const bad = await rekey(cookie, randomB64u43());
    expect([bad.res.status, await errorCode(bad.res)]).toEqual([401, "INVALID_CREDENTIALS"]);
    const skipped = await rekey(cookie, a.authKey, { keyEpoch: 3 });
    expect([skipped.res.status, await errorCode(skipped.res)]).toEqual([409, "VERSION_CONFLICT"]);
    expect(await rowOf(a)).toMatchObject({ keyEpoch: 1, salt: a.salt });
  });

  it("leaves no session for the old one when a login runs at the same moment", async () => {
    for (let i = 0; i < 5; i++) {
      const { a, cookie } = await created();
      const [{ res }, ...logins] = await Promise.all([
        rekey(cookie, a.authKey),
        ...Array.from({ length: 4 }, () => login(a.username, a.authKey)),
      ]);
      expect(res.status).toBe(200);
      expect(await db().select().from(sessions).where(eq(sessions.vaultId, a.vaultId))).toHaveLength(1);
      expect(logins.every((l) => l.status === 200 || l.status === 401)).toBe(true);
    }
  });
});

it("deletes the vault with its history and sessions, and only with the passphrase", async () => {
  const { a, cookie } = await created();
  await put(cookie, 1);
  expect((await remove(cookie, randomB64u43())).status).toBe(401);
  expect(await rowOf(a)).toBeDefined();
  const res = await remove(cookie, a.authKey);
  expect(res.status).toBe(204);
  expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  expect(await rowOf(a)).toBeUndefined();
  for (const t of [history, sessions])
    expect(await db().select().from(t).where(eq(t.vaultId, a.vaultId))).toEqual([]);
  expect((await get(cookie)).status).toBe(401);
  expect((await signup(account(a.username))).status).toBe(201);
});

describe("limits", () => {
  const live = { NODE_ENV: "production" };

  it("stops guesses for a name from one address, and nobody else", async () => {
    const { a } = await created();
    await withEnv(live, async () => {
      const bad = () => login(a.username, randomB64u43(), from("203.0.113.1"));
      // A right login does not use up the limit.
      for (let i = 0; i < 12; i++)
        expect((await login(a.username, a.authKey, from("203.0.113.1"))).status).toBe(200);
      // In parallel, because a check before the count would let them all through.
      const many = await Promise.all(Array.from({ length: 15 }, bad));
      expect(many.filter((r) => r.status === 401)).toHaveLength(10);
      expect(many.filter((r) => r.status === 429)).toHaveLength(5);
      const blocked = await login(a.username, a.authKey, from("203.0.113.1"));
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
      // The owner is somewhere else, and another name at the same address is not touched.
      expect((await login(a.username, a.authKey, from("203.0.113.2"))).status).toBe(200);
      expect((await login(newName(), randomB64u43(), from("203.0.113.1"))).status).toBe(401);
    });
  });

  it("stops guesses for a name from many addresses at 100 an hour", async () => {
    const name = newName();
    await withEnv(live, async () => {
      for (let ip = 1; ip <= 10; ip++)
        for (let i = 0; i < 10; i++)
          expect((await login(name, randomB64u43(), from(`203.0.113.${ip}`))).status).toBe(401);
      expect((await login(name, randomB64u43(), from("203.0.113.99"))).status).toBe(429);
    });
  });

  it("stops one address that tries many names at 50 failures", async () => {
    const { a } = await created();
    await withEnv(live, async () => {
      const at = from("203.0.113.7");
      // A class behind one address: logins that work are not counted.
      for (let i = 0; i < 60; i++) expect((await login(a.username, a.authKey, at)).status).toBe(200);
      const tries = await Promise.all(Array.from({ length: 60 }, () => login(newName(), randomB64u43(), at)));
      expect(tries.filter((r) => r.status === 401)).toHaveLength(50);
      expect(tries.filter((r) => r.status === 429)).toHaveLength(10);
      expect((await login(a.username, a.authKey, at)).status).toBe(429);
      expect((await login(a.username, a.authKey, from("203.0.113.8"))).status).toBe(200);
      // What was refused is no failure, so it leaves no count behind.
      const rows = await db().select().from(rateLimits);
      expect(rows.find((r) => r.key.startsWith("vault-login-ip:") && r.count > 0)?.count).toBe(50);
      expect(rows.filter((r) => r.key.startsWith("vault-login:") && r.count > 0)).toHaveLength(50);
    });
  });

  it("counts wrong passphrases for a new passphrase and for deleting too", async () => {
    const { a, cookie } = await created();
    for (let i = 0; i < 5; i++) {
      expect((await remove(cookie, randomB64u43())).status).toBe(401);
      expect((await rekey(cookie, randomB64u43())).res.status).toBe(401);
    }
    expect((await remove(cookie, a.authKey)).status).toBe(429);
    expect(await rowOf(a)).toBeDefined();
  });

  it("allows 30 questions for a salt a minute and 30 sign-ups an hour per address", async () => {
    const asked = await Promise.all(Array.from({ length: 31 }, () => params(newName())));
    expect(asked.filter((r) => r.status === 429)).toHaveLength(1);
    for (let i = 0; i < 30; i++) expect((await signup(account())).status).toBe(201);
    const a = account();
    expect((await signup(a)).status).toBe(429);
    expect(await rowOf(a)).toBeUndefined();
  });
});

describe("what the server keeps", () => {
  it("holds and logs no username, key or token, and writes no audit row", async () => {
    const written: string[] = [];
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((s) => (written.push(String(s)), true));
    const auditBefore = await db().$count(auditLog);
    const a = account();
    let secrets: string[];
    let stored: string;
    try {
      const cookie = cookieFrom(await signup(a));
      const second = cookieFrom(await login(a.username, a.authKey));
      await put(cookie, 1);
      await put(cookie, 1);
      await login(a.username, randomB64u43());
      const { body } = await rekey(cookie, a.authKey);
      await signup(a);
      secrets = [a.username, a.authKey, body.authKey, ...[cookie, second].map((c) => c.split("=")[1]!)];
      const rows = await Promise.all([vaults, history, sessions, rateLimits].map((t) => db().select().from(t)));
      stored = JSON.stringify(rows);
      // Nor a plain hash of the name, which anybody could look up.
      secrets.push(createHash("sha256").update(a.username).digest("hex"));
    } finally {
      spy.mockRestore();
    }
    for (const s of secrets) {
      expect(stored).not.toContain(s);
      expect(written.join("")).not.toContain(s);
    }
    expect(await db().$count(auditLog)).toBe(auditBefore);
  });

  it("points to no wallet account and no request, and nothing points to it", async () => {
    const links = await db().execute(sql`
      SELECT conrelid::regclass::text AS child, confrelid::regclass::text AS parent FROM pg_constraint
      WHERE contype = 'f' AND (conrelid::regclass::text LIKE 'platform.holder%' OR confrelid::regclass::text LIKE 'platform.holder%')`);
    expect(links.map((l) => `${l.child} ${l.parent}`).sort()).toEqual([
      "platform.holder_sessions platform.holder_vaults",
      "platform.holder_vault_history platform.holder_vaults",
    ]);
  });

  it("stays when the demo is reset", async () => {
    const { a, cookie } = await created();
    await put(cookie, 1);
    await resetDemo(crypto.randomUUID());
    expect((await rowOf(a))!.version).toBe(2);
    expect((await get(cookie)).status).toBe(200);
    expect(await db().select().from(history).where(eq(history.vaultId, a.vaultId))).toHaveLength(1);
  });
});

describe("the switch", () => {
  it("answers 404 on every route while sync is off, with or without the secret", async () => {
    const { a, cookie } = await created();
    for (const changes of [{}, { VAULT_INDEX_SECRET: "" }] as Record<string, string>[])
      await withEnv({ NEXT_PUBLIC_WALLET_SYNC_ENABLED: "false", ...changes }, async () => {
        for (const res of [
          await params(a.username),
          await signup(account()),
          await login(a.username, a.authKey),
          await get(cookie),
          await put(cookie, 1),
          (await rekey(cookie, a.authKey)).res,
          await call(logoutRoute, "/x", { method: "POST", cookie }),
          await remove(cookie, a.authKey),
        ])
          expect([res.status, await errorCode(res)]).toEqual([404, "NOT_FOUND"]);
      });
    expect((await get(cookie)).status).toBe(200);
  });

  it("does not start when sync is on without a good secret", async () => {
    for (const value of ["", "c2hvcnQ="])
      await withEnv({ VAULT_INDEX_SECRET: value }, async () => {
        expect(() => env()).toThrow("VAULT_INDEX_SECRET");
        expect(() => env()).not.toThrow(/c2hvcnQ/);
      });
  });
});
