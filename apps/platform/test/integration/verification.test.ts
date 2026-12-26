import { createPresentation, thumbprint, VCT, type JWK } from "@proofpass/core";
import type {
  CreateRequestResponse,
  PresentationResponse,
  VerifierRequestResponse,
  WalletRequestResponse,
} from "@proofpass/core/api/platform";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as cancelRoute } from "@/app/api/v1/verifier/requests/[id]/cancel/route";
import { GET as pollRoute } from "@/app/api/v1/verifier/requests/[id]/route";
import { POST as createRoute } from "@/app/api/v1/verifier/requests/route";
import { POST as declineRoute } from "@/app/api/v1/requests/[id]/decline/route";
import { POST as presentRoute } from "@/app/api/v1/requests/[id]/presentation/route";
import { GET as walletRoute } from "@/app/api/v1/requests/[id]/route";
import { db } from "@/db/client";
import { rateLimits, verificationRequests } from "@/db/schema";
import { resetEnv } from "@/env";
import { verifyPresentation } from "@/server/verify-presentation";
import { AADHAAR_CLAIMS, DEGREE_CLAIMS, ENROLMENT_CLAIMS, FakeIssuer, newKey, type Issued } from "./fake-issuer";
import { call, closeDb, errorCode, prepare, signIn, VERIFIER_EMAIL, verifierPassword } from "./helpers";

const college = new FakeIssuer(3901, "COLLEGE");
const employer = new FakeIssuer(3902, "EMPLOYER");
const community = new FakeIssuer(3903, "COMMUNITY");
const stranger = new FakeIssuer(3904, "COLLEGE");
const bridge = new FakeIssuer(3906, "BRIDGE");
let cookie: string;

beforeAll(async () => {
  await prepare();
  cookie = await signIn(VERIFIER_EMAIL, verifierPassword());
  await Promise.all([college, employer, community, stranger, bridge].map((i) => i.start()));
  await college.register("Test College");
  await employer.register("Test Corp");
  await community.register("Test Club");
  await bridge.register("Test Bridge");
});
beforeEach(async () => void (await db().delete(rateLimits)));
afterAll(async () => {
  for (const i of [college, employer, community, stranger, bridge]) i.stop();
  await closeDb();
});

const create = (policyId: string, optionalClaims: string[] = []) =>
  call(createRoute, "/api/v1/verifier/requests", { cookie, body: { policyId, optionalClaims } });

async function newRequest(policyId = "student-discount", optionalClaims: string[] = []) {
  const { requestId } = (await (await create(policyId, optionalClaims)).json()) as CreateRequestResponse;
  const res = await call(walletRoute, "/x", { params: { id: requestId } });
  return (await res.json()) as WalletRequestResponse;
}

const present = (issued: Pick<Issued, "credential" | "holder">, request: WalletRequestResponse, disclose: string[]) =>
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
const submit = async (id: string, presentation: string) => {
  const res = await post(id, presentation);
  if (res.status !== 200) throw new Error(`${res.status} ${await res.text()}`);
  return (await res.json()) as PresentationResponse;
};
const poll = async (id: string) =>
  (await (await call(pollRoute, "/x", { cookie, params: { id } })).json()) as VerifierRequestResponse;
const rowOf = async (id: string) =>
  (await db().select().from(verificationRequests).where(eq(verificationRequests.id, id)))[0]!;

const student = () => college.issue(VCT.STUDENT_ENROLMENT, ENROLMENT_CLAIMS);

describe("requests", () => {
  it("TP-03: a forbidden or unknown optional claim gets 400 POLICY_VIOLATION", async () => {
    for (const claims of [["programme"], ["shoeSize"]]) {
      const res = await create("student-discount", claims);
      expect(res.status).toBe(400);
      expect(await errorCode(res)).toBe("POLICY_VIOLATION");
    }
    expect((await create("no-such-policy")).status).toBe(404);
    expect((await create("student-discount", ["institutionName"])).status).toBe(201);
  });

  it("TP-17: another verifier can neither read nor cancel", async () => {
    const { requestId } = await newRequest();
    const other = await signIn("cinema@demo.proofpass", verifierPassword());
    expect((await call(pollRoute, "/x", { cookie: other, params: { id: requestId } })).status).toBe(403);
    expect(
      (await call(cancelRoute, "/x", { method: "POST", cookie: other, params: { id: requestId } })).status,
    ).toBe(403);
  });

  it("decline and cancel are final; an expired request answers 410", async () => {
    const declined = await newRequest();
    const decline = (id: string) => call(declineRoute, "/x", { body: {}, params: { id } });
    expect(await (await decline(declined.requestId)).json()).toEqual({ returnTo: null });
    expect((await decline(declined.requestId)).status).toBe(409);
    expect(await poll(declined.requestId)).toMatchObject({
      state: "DECLINED",
      outcome: "INCOMPLETE",
      outcomeCode: "HOLDER_DECLINED",
    });
    const old = await newRequest();
    await db()
      .update(verificationRequests)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(verificationRequests.id, old.requestId));
    expect((await call(walletRoute, "/x", { params: { id: old.requestId } })).status).toBe(410);
    expect(await rowOf(old.requestId)).toMatchObject({ state: "EXPIRED", nonce: null });
  });
});

describe("presentations", () => {
  it("TP-04: VERIFIED stores only the requested claims; TP-05: a replay is refused", async () => {
    const request = await newRequest("student-discount", ["institutionName"]);
    expect(request.verifier).toMatchObject({ name: "Acme Internships", domainVerified: true });
    const presentation = await present(await student(), request, ["currentStudent"]);
    expect(await submit(request.requestId, presentation)).toEqual({
      outcome: "VERIFIED",
      code: "OK",
      retryAllowed: false,
      verifierName: "Acme Internships",
      disclosedClaimNames: ["currentStudent"],
      returnTo: null,
    });
    const result = await poll(request.requestId);
    expect(result).toMatchObject({
      state: "COMPLETED",
      outcome: "VERIFIED",
      outcomeCode: "OK",
      disclosedClaims: { currentStudent: true },
      issuerName: "Test College",
      assurance: "ISSUED_BY_INSTITUTION",
      evidence: null,
    });
    expect(result.checks).toHaveLength(8);
    expect(result.checks.every((c) => c.passed === true)).toBe(true);
    expect((await rowOf(request.requestId)).nonce).toBeNull();

    const replay = await post(request.requestId, presentation);
    expect(replay.status).toBe(409);
    expect(await errorCode(replay)).toBe("REQUEST_ALREADY_USED");
  });

  it("TP-06: a presentation for request A fails on request B", async () => {
    const [a, b] = [await newRequest(), await newRequest()];
    const forA = await present(await student(), a, ["currentStudent"]);
    expect(await submit(b.requestId, forA)).toMatchObject({ outcome: "REJECTED", code: "NONCE_MISMATCH" });
  });

  it("TP-07: revoked and suspended credentials are refused", async () => {
    for (const [value, code] of [[1, "CREDENTIAL_REVOKED"], [2, "CREDENTIAL_SUSPENDED"]] as const) {
      const issued = await student();
      college.setStatus(issued.idx, value);
      const request = await newRequest();
      const res = await submit(request.requestId, await present(issued, request, ["currentStudent"]));
      expect(res).toMatchObject({ outcome: "REJECTED", code, disclosedClaimNames: [] });
      const result = await poll(request.requestId);
      expect(result).toMatchObject({ state: "COMPLETED", outcomeCode: code, disclosedClaims: {} });
      expect(result.checks.find((c) => c.id === "status")?.passed).toBe(false);
    }
  });

  it("TP-09: a listed key that is not onchain is refused; TP-31: the request stays open", async () => {
    const rogue = await newKey();
    college.keys.push(rogue);
    const request = await newRequest();
    const bad = await college.issue(VCT.STUDENT_ENROLMENT, ENROLMENT_CLAIMS, rogue);
    expect(await submit(request.requestId, await present(bad, request, ["currentStudent"]))).toMatchObject({
      outcome: "REJECTED",
      code: "SIGNING_KEY_NOT_AUTHORISED",
      retryAllowed: false,
    });
    college.keys.pop();

    const good = await student();
    const presentation = await present(good, request, ["currentStudent"]);
    const [head, payload, signature] = presentation.split("~")[0]!.split(".") as [string, string, string];
    const flipped = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
    const tampered = presentation.replace(`${head}.${payload}.${signature}`, `${head}.${payload}.${flipped}`);
    expect(await submit(request.requestId, tampered)).toMatchObject({ code: "BAD_ISSUER_SIGNATURE" });
    expect(await rowOf(request.requestId)).toMatchObject({
      state: "PENDING",
      attempts: 0,
      lastErrorCode: "BAD_ISSUER_SIGNATURE",
    });
    // The verifier's request was not burned.
    expect(await submit(request.requestId, presentation)).toMatchObject({ outcome: "VERIFIED" });
  });

  it("TP-12: an unregistered issuer is refused without any request to it", async () => {
    const request = await newRequest();
    const issued = await stranger.issue(VCT.STUDENT_ENROLMENT, ENROLMENT_CLAIMS);
    const res = await submit(request.requestId, await present(issued, request, ["currentStudent"]));
    expect(res).toMatchObject({ outcome: "REJECTED", code: "ISSUER_NOT_REGISTERED" });
    expect(stranger.hits).toBe(0);
  });

  it("TP-14: 20 submissions at the same time give exactly one VERIFIED", async () => {
    const request = await newRequest();
    const presentation = await present(await student(), request, ["currentStudent"]);
    // Below the route, so that the rate limit does not hide the lock.
    const all = await Promise.allSettled(
      Array.from({ length: 20 }, () => verifyPresentation(request.requestId, presentation)),
    );
    const verified = all.filter((x) => x.status === "fulfilled" && x.value.outcome === "VERIFIED");
    expect(verified).toHaveLength(1);
    for (const x of all)
      if (x.status === "rejected")
        expect(["REQUEST_BUSY", "REQUEST_ALREADY_USED"]).toContain((x.reason as { code: string }).code);
    expect((await rowOf(request.requestId)).attempts).toBe(1);
  });

  it("TP-11: metadata down gives UNABLE_TO_VERIFY and changes nothing", async () => {
    const request = await newRequest();
    const presentation = await present(await student(), request, ["currentStudent"]);
    college.metadataDown = true;
    const res = await submit(request.requestId, presentation);
    college.metadataDown = false;
    expect(res).toMatchObject({
      outcome: "UNABLE_TO_VERIFY",
      code: "ISSUER_METADATA_UNAVAILABLE",
      retryAllowed: true,
    });
    expect(await rowOf(request.requestId)).toMatchObject({ state: "PENDING", attempts: 0 });
  });

  it("TP-23: status list down releases the request; TP-32: the fourth try is refused", async () => {
    const issued = await student();
    const request = await newRequest();
    const presentation = await present(issued, request, ["currentStudent"]);
    college.statusDown = true;
    expect(await submit(request.requestId, presentation)).toMatchObject({
      outcome: "UNABLE_TO_VERIFY",
      code: "STATUS_UNAVAILABLE",
      retryAllowed: true,
    });
    expect(await rowOf(request.requestId)).toMatchObject({
      state: "PENDING",
      lastErrorCode: "STATUS_UNAVAILABLE",
      attempts: 1,
      outcome: null,
    });
    college.statusDown = false;
    expect(await submit(request.requestId, presentation)).toMatchObject({ outcome: "VERIFIED" });

    const second = await newRequest();
    const again = await present(issued, second, ["currentStudent"]);
    college.statusDown = true;
    const retry = [];
    for (let i = 0; i < 3; i++) retry.push((await submit(second.requestId, again)).retryAllowed);
    college.statusDown = false;
    expect(retry).toEqual([true, true, false]);
    expect(await errorCode(await post(second.requestId, again))).toBe("REQUEST_ATTEMPTS_EXHAUSTED");
  });

  it("TP-35: one age policy accepts several types and only the age claim", async () => {
    const enrolment = await student();
    const job = await employer.issue(VCT.EMPLOYMENT, {
      currentEmployee: true,
      employerName: "Test Corp",
      role: "Analyst",
      department: "Finance",
      employedSince: "2025-01",
      ageOver18: true,
      ageOver21: true,
    });
    for (const issued of [enrolment, job]) {
      const request = await newRequest("age-over-18");
      await submit(request.requestId, await present(issued, request, ["ageOver18"]));
      expect(await poll(request.requestId)).toMatchObject({
        outcome: "VERIFIED",
        disclosedClaims: { ageOver18: true },
      });
    }
    const r1 = await newRequest("age-over-18");
    const degree = await college.issue(VCT.DEGREE, DEGREE_CLAIMS);
    expect(await submit(r1.requestId, await present(degree, r1, []))).toMatchObject({
      code: "WRONG_CREDENTIAL_TYPE",
    });
    const r2 = await newRequest("age-over-18");
    expect(
      await submit(r2.requestId, await present(job, r2, ["ageOver18", "employerName"])),
    ).toMatchObject({ outcome: "REJECTED", code: "UNREQUESTED_DISCLOSURE", disclosedClaimNames: [] });
    expect((await rowOf(r2.requestId)).disclosedClaims).toEqual({});
  });

  it("a false age fact is still VERIFIED (P-4), a missing claim is INCOMPLETE", async () => {
    const r1 = await newRequest("age-over-21");
    expect(await submit(r1.requestId, await present(await student(), r1, ["ageOver21"]))).toMatchObject({
      outcome: "VERIFIED",
    });
    expect((await poll(r1.requestId)).disclosedClaims).toEqual({ ageOver21: false });
    const r2 = await newRequest();
    expect(await submit(r2.requestId, await present(await student(), r2, []))).toMatchObject({
      outcome: "INCOMPLETE",
      code: "REQUIRED_CLAIM_MISSING",
    });
  });

  it("TP-38: an issuer cannot sign a type of another kind", async () => {
    const r1 = await newRequest("degree-check");
    const degree = await community.issue(VCT.DEGREE, DEGREE_CLAIMS);
    const r2 = await newRequest("age-over-18");
    const aadhaar = await college.issue(VCT.AADHAAR_QR, {
      ageOver18: true,
      ageOver21: true,
      name: "Test Person",
      gender: "F",
      state: "Goa",
    });
    expect(await submit(r1.requestId, await present(degree, r1, ["degreeAwarded"]))).toMatchObject({
      outcome: "REJECTED",
      code: "VCT_NOT_ALLOWED_FOR_ISSUER",
    });
    expect(await submit(r2.requestId, await present(aadhaar, r2, ["ageOver18"]))).toMatchObject({
      outcome: "REJECTED",
      code: "VCT_NOT_ALLOWED_FOR_ISSUER",
    });
  });
});

describe("TP-20 no holder identifier in the platform database", () => {
  it("has no such column, and no trace of a finished verification", async () => {
    const columns = await db().execute<{ name: string }>(
      sql`SELECT table_name || '.' || column_name AS name FROM information_schema.columns WHERE table_schema = 'platform'`,
    );
    expect(columns.length).toBeGreaterThan(50);
    // The encrypted wallets (DV-80) are the one place for a holder: exactly these columns, none readable.
    const isVault = (n: string) => /^holder_(?:vaults|vault_history|sessions)\./.test(n);
    const names = columns.map((c) => c.name);
    expect(names.filter(isVault).sort()).toEqual([
      ...["created_at", "expires_at", "token_hash", "vault_id"].map((c) => `holder_sessions.${c}`),
      ...["ciphertext", "iv", "saved_at", "vault_id", "version"].map((c) => `holder_vault_history.${c}`),
      ...["auth_hash", "ciphertext", "created_at", "iv", "key_epoch", "salt", "suite", "updated_at"].map((c) => `holder_vaults.${c}`),
      ...["username_hash", "vault_id", "version", "wrapped_iv", "wrapped_key"].map((c) => `holder_vaults.${c}`),
    ]);
    expect(names.filter((n) => !isVault(n)).filter((n) => /holder|thumbprint|credential|presentation|cnf|status_idx/.test(n))).toEqual([]);

    const issued = await student();
    const request = await newRequest();
    const presentation = await present(issued, request, ["currentStudent"]);
    await submit(request.requestId, presentation);
    const [jwt, ...rest] = presentation.split("~");
    const markers = [
      await thumbprint(publicOf(issued.holder)),
      issued.holder.x!,
      request.nonce,
      ...jwt!.split("."),
      ...rest.flatMap((p) => p.split(".")).filter((p) => p.length > 30),
    ];
    const tables = await db().execute<{ t: string }>(
      sql`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'platform'`,
    );
    for (const { t } of tables) {
      const dump = await db().execute<{ row: string }>(
        sql`SELECT x::text AS row FROM platform.${sql.identifier(t)} x`,
      );
      const text = dump.map((d) => d.row).join("\n");
      for (const m of markers) expect(text.includes(m), t).toBe(false);
    }
  });
});

const publicOf = ({ kty, crv, x, y }: JWK): JWK => ({ kty, crv, x, y });

describe("TP-39 documents checked by the bridge", () => {
  const share = async (issued: Issued, claim = "ageOver21", policy = "age-over-21") => {
    const request = await newRequest(policy);
    const answer = await submit(request.requestId, await present(issued, request, [claim]));
    return { answer, result: await poll(request.requestId) };
  };
  const document = (evidence?: "TEST" | "OFFICIAL") =>
    bridge.issue(VCT.AADHAAR_QR, AADHAAR_CLAIMS, undefined, evidence);

  it("accepts test evidence in demo mode and labels the result", async () => {
    const { answer, result } = await share(await document("TEST"));
    expect(answer).toMatchObject({ outcome: "VERIFIED", code: "OK" });
    expect(result).toMatchObject({
      assurance: "DOCUMENT_ATTESTED",
      evidence: "TEST",
      disclosedClaims: { ageOver21: true },
    });
    expect(Object.keys(result.disclosedClaims)).toEqual(["ageOver21"]);
  });

  it("refuses test evidence outside demo mode, but not official evidence", async () => {
    process.env.DEMO_MODE = "false";
    resetEnv();
    try {
      const { answer, result } = await share(await document("TEST"));
      expect(answer).toMatchObject({ outcome: "REJECTED", code: "TEST_EVIDENCE_NOT_ACCEPTED" });
      expect(result.disclosedClaims).toEqual({});
      expect((await share(await document("OFFICIAL"))).answer.code).toBe("OK");
    } finally {
      process.env.DEMO_MODE = "true";
      resetEnv();
    }
  });

  it("refuses a bridge credential without evidence and a college credential with it", async () => {
    const refused = { outcome: "REJECTED", code: "BAD_CREDENTIAL_PAYLOAD" };
    expect((await share(await document())).answer).toMatchObject(refused);
    const marked = await college.issue(VCT.STUDENT_ENROLMENT, ENROLMENT_CLAIMS, undefined, "TEST");
    const { answer } = await share(marked, "currentStudent", "student-discount");
    expect(answer).toMatchObject(refused);
  });
});
