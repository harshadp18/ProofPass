/** Wallet accounts: a request sent to an email arrives in that inbox, and leaves no trace (DV-52). */
import { demoStudentEmail, deriveMailboxSecret, mailboxHash, randomB64u43 } from "@proofpass/core";
import type { CreateRequestResponse, WalletInboxResponse } from "@proofpass/core/api/platform";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { POST as declineRoute } from "@/app/api/v1/requests/[id]/decline/route";
import { GET as walletRoute } from "@/app/api/v1/requests/[id]/route";
import { POST as cancelRoute } from "@/app/api/v1/verifier/requests/[id]/cancel/route";
import { GET as pollRoute } from "@/app/api/v1/verifier/requests/[id]/route";
import { POST as createRoute } from "@/app/api/v1/verifier/requests/route";
import { GET as inboxRoute } from "@/app/api/v1/wallet/inbox/route";
import { db } from "@/db/client";
import { rateLimits, verificationRequests as r, verifiers, walletAccounts } from "@/db/schema";
import { call, closeDb, errorCode, PLATFORM, prepare, signIn, STUDENT_PASSWORD, VERIFIER_EMAIL, verifierPassword } from "./helpers";

const ONE = demoStudentEmail("DEMO-001");
const TWO = demoStudentEmail("DEMO-002");
let cookie: string;
let secretOne: string;
let secretTwo: string;

beforeAll(async () => {
  await prepare();
  cookie = await signIn(VERIFIER_EMAIL, verifierPassword());
  secretOne = await deriveMailboxSecret(STUDENT_PASSWORD, PLATFORM, ONE);
  secretTwo = await deriveMailboxSecret(STUDENT_PASSWORD, PLATFORM, TWO);
});
beforeEach(async () => void (await db().delete(rateLimits)));
afterAll(closeDb);

const create = (extra: Record<string, unknown>) =>
  call(createRoute, "/api/v1/verifier/requests", {
    cookie,
    body: { policyId: "student-discount", optionalClaims: [], ...extra },
  });
const send = async (walletEmail: string) =>
  ((await (await create({ walletEmail })).json()) as CreateRequestResponse).requestId;
const inbox = (secret?: string) =>
  call(inboxRoute, "/api/v1/wallet/inbox", { headers: secret ? { "x-mailbox-secret": secret } : {} });
const waiting = async (secret: string) =>
  ((await (await inbox(secret)).json()) as WalletInboxResponse).requests.map((x) => x.requestId);
const accountOf = async (id: string) =>
  (await db().select({ account: r.walletAccountId }).from(r).where(eq(r.id, id)))[0]!.account;

it("delivers a request to one wallet only, and reading it is not an answer", async () => {
  const id = await send(ONE.toUpperCase());
  const res = await inbox(secretOne);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const body = (await res.json()) as WalletInboxResponse;
  expect(body.issuerOrigins).toEqual(["http://localhost:3901"]);
  expect(body.requests[0]).toMatchObject({ requestId: id, verifierName: "Acme Internships" });
  expect(await waiting(secretTwo)).not.toContain(id);
  // Opening it, and leaving again, keeps it in the inbox.
  await call(walletRoute, "/x", { params: { id } });
  expect(await waiting(secretOne)).toContain(id);
});

it.each([
  ["declined", (id: string) => call(declineRoute, "/x", { body: {}, params: { id } })],
  ["cancelled", (id: string) => call(cancelRoute, "/x", { method: "POST", cookie, params: { id } })],
  [
    "expired",
    async (id: string) => {
      await db().update(r).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(r.id, id));
      return call(pollRoute, "/x", { cookie, params: { id } });
    },
  ],
])("forgets the wallet when the request is %s", async (_name, close) => {
  const id = await send(ONE);
  expect(await accountOf(id)).not.toBeNull();
  expect((await close(id)).ok).toBe(true);
  expect(await accountOf(id)).toBeNull();
  expect(await waiting(secretOne)).not.toContain(id);
});

it("hides requests of a suspended verifier", async () => {
  const id = await send(TWO);
  const [row] = await db().select({ verifier: r.verifierId }).from(r).where(eq(r.id, id));
  const state = (value: "ACTIVE" | "SUSPENDED") =>
    db().update(verifiers).set({ state: value }).where(eq(verifiers.id, row!.verifier));
  await state("SUSPENDED");
  expect(await waiting(secretTwo)).not.toContain(id);
  await state("ACTIVE");
  expect(await waiting(secretTwo)).toContain(id);
});

it("answers the same for an unknown email", async () => {
  const known = await create({ walletEmail: ONE });
  const unknown = await create({ walletEmail: "nobody@demo.proofpass" });
  expect(unknown.status).toBe(known.status);
  const keys = async (res: Response) => Object.keys((await res.json()) as object);
  expect(await keys(unknown)).toEqual(await keys(known));
});

it("refuses a wrong secret, and a request with both a wallet and a return address", async () => {
  for (const secret of [undefined, "short", randomB64u43(), await mailboxHash(secretOne)]) {
    const res = await inbox(secret);
    expect(res.status).toBe(401);
    expect(await errorCode(res)).toBe("BAD_MAILBOX");
  }
  const both = await create({ walletEmail: ONE, returnUrl: "http://localhost/x", state: randomB64u43() });
  expect(both.status).toBe(400);
});

it("stores only a hash of the mailbox secret, for every demo student", async () => {
  const accounts = await db().select().from(walletAccounts);
  expect(accounts).toHaveLength(5);
  const stored = JSON.stringify(accounts);
  for (const secret of [secretOne, STUDENT_PASSWORD]) expect(stored).not.toContain(secret);
  // One origin cannot use the secret of another one.
  const other = await deriveMailboxSecret(STUDENT_PASSWORD, "http://localhost:3001", ONE);
  expect((await inbox(other)).status).toBe(401);
});
