import { issuerIdHash, kidToBytes32 } from "@proofpass/core";
import { eq } from "drizzle-orm";
import { privateKeyToAccount } from "viem/accounts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as listRoute, POST as registerRoute } from "@/app/api/v1/admin/issuers/route";
import { POST as previewRoute } from "@/app/api/v1/admin/issuers/preview/route";
import { POST as stateRoute } from "@/app/api/v1/admin/issuers/[id]/state/route";
import { GET as resolveRoute } from "@/app/api/v1/issuers/resolve/route";
import { db } from "@/db/client";
import { auditLog, issuers } from "@/db/schema";
import { registryReader } from "@/server/chain";
import { FakeIssuer } from "./fake-issuer";
import { ADMIN_EMAIL, adminPassword, call, closeDb, errorCode, prepare, signIn, VERIFIER_EMAIL, verifierPassword } from "./helpers";
import { hardhatKey } from "./test-env";

const issuer = new FakeIssuer(3911, "COLLEGE");
const controllerAddress = privateKeyToAccount(hardhatKey(1)).address;
let cookie: string;

beforeAll(async () => {
  await prepare();
  cookie = await signIn(ADMIN_EMAIL, adminPassword());
  await issuer.start();
});
afterAll(async () => {
  issuer.stop();
  await closeDb();
});

const rows = () => db().select().from(issuers).where(eq(issuers.origin, issuer.origin));
const register = (extra: object = {}, c = cookie) =>
  call(registerRoute, "/api/v1/admin/issuers", {
    cookie: c,
    body: {
      name: "Test College",
      origin: issuer.origin,
      kind: "COLLEGE",
      controllerAddress,
      initialKid: issuer.keys[0]!.kid,
      ...extra,
    },
  });

describe("TP-01 issuer registration", () => {
  it("is only for platform admins", async () => {
    const recruiter = await signIn(VERIFIER_EMAIL, verifierPassword());
    expect((await register({}, recruiter)).status).toBe(403);
    expect((await register({}, "")).status).toBe(401);
  });

  it("previews the metadata and refuses anything but an origin", async () => {
    const preview = (origin: string) => call(previewRoute, "/x", { cookie, body: { origin } });
    expect(await (await preview(issuer.origin)).json()).toMatchObject({
      origin: issuer.origin,
      metadataUri: `${issuer.origin}/.well-known/jwt-vc-issuer`,
      keys: [{ kid: issuer.keys[0]!.kid, thumbprintBytes32: kidToBytes32(issuer.keys[0]!.kid) }],
    });
    for (const bad of [`${issuer.origin}/`, `${issuer.origin}/path`, "http://example.com"])
      expect((await preview(bad)).status).toBe(400);
    issuer.metadataDown = true;
    expect((await preview(issuer.origin)).status).toBeGreaterThanOrEqual(400);
    issuer.metadataDown = false;
  });

  it("writes the chain and the database", async () => {
    expect(await errorCode(await register({ initialKid: "not-listed" }))).toBe("BAD_METADATA");
    expect((await register({ kind: "SCHOOL" })).status).toBe(400); // TP-36
    expect(await rows()).toHaveLength(0);

    const res = await register();
    expect(res.status).toBe(201);
    const { id, registerTx } = (await res.json()) as { id: string; registerTx: string };
    expect(registerTx).toMatch(/^0x[0-9a-f]{64}$/);
    expect(await rows()).toMatchObject([{ id, state: "ACTIVE", registerTx }]);
    const onchain = await registryReader().getIssuer(issuerIdHash(issuer.origin));
    expect(onchain).toMatchObject({ active: true, exists: true, controller: controllerAddress });
    const audits = await db().select().from(auditLog).where(eq(auditLog.target, id));
    expect(audits.map((a) => a.action)).toEqual(["ISSUER_REGISTERED"]);
    expect(await errorCode(await register())).toBe("ALREADY_EXISTS");

    const resolved = await call(resolveRoute, `/x?origin=${encodeURIComponent(issuer.origin)}`);
    expect(await resolved.json()).toEqual({
      origin: issuer.origin,
      name: "Test College",
      kind: "COLLEGE",
      state: "ACTIVE",
    });
    const list = await call(listRoute, "/x", { cookie });
    expect(((await list.json()) as { items: unknown[] }).items).toContainEqual(
      expect.objectContaining({ id, state: "ACTIVE" }),
    );
  });

  it("changes the state onchain first", async () => {
    const [row] = await rows();
    const set = (active: boolean) =>
      call(stateRoute, "/x", { cookie, body: { active }, params: { id: row!.id } });
    expect(await (await set(false)).json()).toMatchObject({ state: "SUSPENDED" });
    expect((await registryReader().getIssuer(issuerIdHash(issuer.origin))).active).toBe(false);
    expect((await set(false)).status).toBe(409);
    expect(await (await set(true)).json()).toMatchObject({ state: "ACTIVE" });
  });

  it("leaves no row when the transaction fails", async () => {
    // The issuer is still onchain, so a second registration reverts.
    await db().delete(issuers).where(eq(issuers.origin, issuer.origin));
    const res = await register();
    expect(res.status).toBe(502);
    expect(await rows()).toHaveLength(0);
  });
});
