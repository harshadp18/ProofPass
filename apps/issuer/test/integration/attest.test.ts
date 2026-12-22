/** TI-24 to TI-27 and TI-29: the attestation routes of the bridge. The documents are synthetic. */
import { generateKeyPairSync } from "node:crypto";
import {
  createPopJwt,
  createPresentation,
  generateP256,
  getStatus,
  parseCompactJwt,
  STATUS_INVALID,
  VCT,
  verifySdJwtPresentation,
  type JWK,
} from "@proofpass/core";
import { verifyStatusListToken } from "@proofpass/core/status/token";
import {
  AttestationsResponse,
  AttestNonceResponse,
  AttestResponse,
} from "@proofpass/core/api/bridge";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildBody, signBody, tamper, toText } from "../../../../packages/attest/scripts/aadhaar-payload";
import { GET as metadataRoute } from "@/app/.well-known/jwt-vc-issuer/route";
import { POST as aadhaarRoute } from "@/app/api/v1/attest/aadhaar-qr/route";
import { POST as nonceRoute } from "@/app/api/v1/attest/nonce/route";
import { GET as attestationsRoute } from "@/app/api/v1/attestations/route";
import { POST as statusRoute } from "@/app/api/v1/attestations/[credentialId]/status/route";
import { GET as listRoute } from "@/app/status/[listId]/route";
import { db } from "@/db/client";
import { statusLists } from "@/db/schema";
import { resetEnv } from "@/env";
import { adminCookie, clearRateLimits } from "./flows";
import { call, closeDb, errorCode, ISSUER, PLATFORM, prepare } from "./helpers";
import { SUPERUSER_URL, TEST_DB } from "./test-env";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;

vi.mock("@/server/anchors", () => ({
  aadhaarAnchors: () => [{ label: "Unit test signer", evidence: "TEST", key: publicKey }],
}));
const verifier = vi.hoisted(() => ({ spy: vi.fn() }));
vi.mock("@proofpass/attest", async (original) => {
  const real = await original<typeof import("@proofpass/attest")>();
  verifier.spy.mockImplementation(real.verifyAadhaarQr);
  return { ...real, verifyAadhaarQr: verifier.spy };
});

const MARKERS = {
  name: "Zyxmarker Qwertzholder",
  dob: "17-03-1991",
  gender: "T",
  state: "Markerstatepradesh",
  reference: "918273645546372819055",
};
const genuine = signBody(buildBody(MARKERS), privateKey);
const QR = toText(genuine);
const TAMPERED = toText(tamper(genuine, "1991", "1981"));
const STRANGER = toText(signBody(buildBody(MARKERS), stranger));

const setKind = (kind: string) => {
  process.env.ISSUER_KIND = kind;
  resetEnv();
};
let holder: JWK;
beforeAll(async () => {
  await prepare();
  holder = (await generateP256()).privateJwk;
  setKind("BRIDGE");
});
afterAll(async () => {
  setKind("COLLEGE");
  await closeDb();
});
beforeEach(async () => {
  await clearRateLimits();
  verifier.spy.mockClear();
});

const wallet = (body: unknown) =>
  call(aadhaarRoute, "/api/v1/attest/aadhaar-qr", { body, origin: PLATFORM });
const newNonce = async () =>
  AttestNonceResponse.parse(
    await (await call(nonceRoute, "/api/v1/attest/nonce", { body: {}, origin: PLATFORM })).json(),
  ).cNonce;
const prove = async (over: { nonce?: string; audience?: string } = {}) =>
  createPopJwt({
    holderPrivateJwk: holder,
    audience: over.audience ?? ISSUER,
    nonce: over.nonce ?? (await newNonce()),
    now: Math.floor(Date.now() / 1000),
  });
const attest = async (qr: string) => wallet({ qr, proof: await prove(), consent: true });

/** Every row of every table of the test database as text. */
async function dump(): Promise<string> {
  const root = postgres(SUPERUSER_URL.replace(/\/[^/]*$/, `/${TEST_DB}`), { max: 1 });
  try {
    const tables = await root<{ name: string }[]>`
      SELECT quote_ident(table_schema) || '.' || quote_ident(table_name) AS name
      FROM information_schema.tables
      WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')`;
    const rows: string[] = [];
    for (const { name } of tables)
      for (const r of await root.unsafe(`SELECT t::text AS row FROM ${name} t`)) rows.push(r.row);
    return rows.join("\n");
  } finally {
    await root.end();
  }
}

describe("TI-24 and TI-25 nothing of the document is stored or logged", () => {
  it("mints for a genuine code and keeps only the status row", async () => {
    const written: string[] = [];
    const capture = (chunk: unknown) => (written.push(String(chunk)), true);
    const spies = [
      vi.spyOn(process.stdout, "write").mockImplementation(capture as never),
      vi.spyOn(process.stderr, "write").mockImplementation(capture as never),
      ...(["log", "info", "warn", "error"] as const).map((m) =>
        vi.spyOn(console, m).mockImplementation((...a) => void written.push(a.map(String).join(" "))),
      ),
    ];
    const responses: Response[] = [];
    let unsafe: Response;
    try {
      for (const qr of [QR, TAMPERED, STRANGER]) responses.push(await attest(qr));
      // An unexpected failure is logged too, without the document.
      verifier.spy.mockImplementationOnce(() => {
        throw new Error(`failed for ${MARKERS.name}`);
      });
      unsafe = await attest(QR);
    } finally {
      for (const s of spies) s.mockRestore();
    }
    expect(unsafe.status).toBe(500);
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200]);
    for (const r of responses) expect(r.headers.get("cache-control")).toBe("no-store");
    const [minted, tampered, unknown] = await Promise.all(
      responses.map(async (r) => AttestResponse.parse(await r.json())),
    );
    expect(tampered).toEqual({
      minted: false,
      verdict: "TAMPERED_SIGNATURE",
      reason: "DIGEST_MISMATCH",
      evidence: "TEST",
      signerLabel: "Unit test signer",
    });
    expect(unknown).toMatchObject({ minted: false, reason: "UNKNOWN_SIGNER", evidence: null });
    if (!minted?.minted) throw new Error("not minted");
    const { payload } = parseCompactJwt(minted.credential.split("~")[0]!);
    expect(payload).toMatchObject({ iss: ISSUER, vct: VCT.AADHAAR_QR, pp_evidence: "TEST" });

    const parts = minted.credential.split("~").filter(Boolean);
    const forbidden = [
      MARKERS.name,
      "Zyxmarker",
      MARKERS.state,
      MARKERS.dob,
      "1991-03-17",
      MARKERS.reference,
      ...[QR, TAMPERED, STRANGER].flatMap((t) => [t.slice(0, 40), t.slice(1500, 1540), t.slice(-40)]),
      // The credential itself: signed part and disclosures.
      ...parts,
      parts[0]!.split(".")[2]!,
    ];
    const stored = await dump();
    const logged = written.join("\n");
    expect(stored).toContain(minted.credentialId);
    expect(stored).toContain("DOCUMENT_REJECTED");
    expect(logged).toContain("unhandled_error");
    for (const value of forbidden) {
      expect(stored.includes(value), `stored: ${value.slice(0, 30)}`).toBe(false);
      expect(logged.includes(value), `logged: ${value.slice(0, 30)}`).toBe(false);
    }
  });

  it("attested_credentials has exactly the columns of SPEC §7.1", async () => {
    const rows = await db().execute<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'issuer' AND table_name = 'attested_credentials'",
    );
    expect([...rows].map((r) => r.column_name).sort()).toEqual(
      [
        "anchor_tx",
        "created_at",
        "credential_id",
        "expires_at",
        "revoked_at",
        "state",
        "status_index",
        "updated_at",
        "vct",
      ],
    );
  });
});

describe("TI-26 the proof comes before the document", () => {
  const refused = async (body: unknown, code: string, status = 400) => {
    const res = await wallet(body);
    expect(res.status).toBe(status);
    expect(await errorCode(res)).toBe(code);
    expect(verifier.spy).not.toHaveBeenCalled();
  };
  it("refuses an expired nonce", async () => {
    const real = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(real - 301_000);
    const nonce = await newNonce();
    clock.mockRestore();
    await refused({ qr: QR, proof: await prove({ nonce }), consent: true }, "BAD_PROOF");
  });
  it("refuses an altered or invented nonce", async () => {
    const nonce = await newNonce();
    const altered = (nonce[0] === "A" ? "B" : "A") + nonce.slice(1);
    for (const n of [altered, "A".repeat(43), "short"])
      await refused({ qr: QR, proof: await prove({ nonce: n }), consent: true }, "BAD_PROOF");
  });
  it("refuses another audience and an empty or missing proof", async () => {
    const audience = "http://localhost:3999";
    await refused({ qr: QR, proof: await prove({ audience }), consent: true }, "BAD_PROOF");
    await refused({ qr: QR, proof: "", consent: true }, "BAD_PROOF");
    await refused({ qr: QR, consent: true }, "BAD_PROOF");
  });
  it("refuses a request without consent", async () => {
    await refused({ qr: QR, proof: await prove(), consent: false }, "VALIDATION_FAILED");
    await refused({ qr: QR, proof: await prove() }, "VALIDATION_FAILED");
  });
  it("refuses more than 64 KB, another content type and a foreign origin", async () => {
    await refused({ qr: QR, proof: "x".repeat(70_000), consent: true }, "PAYLOAD_TOO_LARGE", 413);
    const text = await call(aadhaarRoute, "/api/v1/attest/aadhaar-qr", {
      body: {},
      origin: PLATFORM,
      headers: { "content-type": "text/plain" },
    });
    expect(text.status).toBe(415);
    const foreign = await call(aadhaarRoute, "/x", { body: {}, origin: "http://evil.example" });
    expect(foreign.status).toBe(403);
  });
});

describe("TI-27 bridge routes", () => {
  it("lists attestations without claims and changes their status", async () => {
    const minted = AttestResponse.parse(await (await attest(QR)).json());
    if (!minted.minted) throw new Error("not minted");
    const cookie = await adminCookie();
    const list = async () =>
      AttestationsResponse.parse(
        await (await call(attestationsRoute, "/api/v1/attestations", { cookie })).json(),
      ).items[0]!;
    const item = await list();
    expect(item).toMatchObject({ credentialId: minted.credentialId, state: "ISSUED" });
    expect((await call(attestationsRoute, "/api/v1/attestations")).status).toBe(401);

    const change = (body: object) =>
      call(statusRoute, "/x", { cookie, body, params: { credentialId: minted.credentialId } });
    const revoke = { action: "REVOKE", reason: "OTHER" };
    expect((await change({ action: "REINSTATE" })).status).toBe(409);
    expect(await (await change(revoke)).json()).toMatchObject({ state: "REVOKED" });
    expect(await errorCode(await change(revoke))).toBe("INVALID_TRANSITION");
    expect((await list()).state).toBe("REVOKED");
    const [row] = await db().select({ bytes: statusLists.bytes }).from(statusLists);
    expect(getStatus(new Uint8Array(row!.bytes), item.statusIndex)).toBe(STATUS_INVALID);
  });

  it("does not exist on another issuer kind", async () => {
    const cookie = await adminCookie();
    setKind("COLLEGE");
    try {
      const params = { credentialId: crypto.randomUUID() };
      for (const res of [
        await call(nonceRoute, "/x", { body: {}, origin: PLATFORM }),
        await wallet({ qr: QR, proof: "x", consent: true }),
        await call(attestationsRoute, "/x", { cookie }),
        await call(statusRoute, "/x", { cookie, body: {}, params }),
      ])
        expect(res.status).toBe(404);
    } finally {
      setKind("BRIDGE");
    }
  });
});

describe("TI-29 a bridge credential and its status", () => {
  /** Checks the credential as the platform does, with the public documents of the bridge only. */
  async function check(credential: string) {
    const metadata = (await (await call(metadataRoute, "/x")).json()) as { jwks: { keys: JWK[] } };
    const resolveKey = async (kid: string) => metadata.jwks.keys.find((k) => k.kid === kid) ?? null;
    const now = Math.floor(Date.now() / 1000);
    const request = {
      audience: PLATFORM,
      nonce: "N".repeat(43),
      vcts: [VCT.AADHAAR_QR],
      requiredClaims: ["ageOver21"],
      optionalClaims: [],
    };
    const presentation = await createPresentation({
      credential,
      disclose: ["ageOver21"],
      holderPrivateJwk: holder,
      audience: request.audience,
      nonce: request.nonce,
      now,
    });
    return verifySdJwtPresentation(
      { presentation, request, now },
      {
        issuerKind: () => "BRIDGE",
        acceptTestEvidence: true,
        resolveIssuerKey: async (_iss, kid) => ({ ok: true, publicJwk: (await resolveKey(kid))! }),
        resolveStatus: async (uri, idx) => {
          const listId = new URL(uri).pathname.split("/").at(-1)!;
          const token = await (await call(listRoute, "/x", { params: { listId } })).text();
          const list = await verifyStatusListToken(token, { uri, now, resolveKey });
          if (!list.ok) throw new Error(list.code);
          return { ok: true, value: getStatus(list.bytes, idx) };
        },
      },
    );
  }
  const mint = async () => {
    const r = AttestResponse.parse(await (await attest(QR)).json());
    if (!r.minted) throw new Error("not minted");
    return r;
  };

  it("verifies with metadata and status list until it is revoked by its id", async () => {
    const [first, second] = [await mint(), await mint()];
    for (const { credential } of [first, second])
      expect(await check(credential)).toMatchObject({
        ok: true,
        evidence: "TEST",
        disclosedClaims: { ageOver21: true },
      });

    const cookie = await adminCookie();
    const revoke = (credentialId: string) =>
      call(statusRoute, "/x", {
        cookie,
        body: { action: "REVOKE", reason: "OTHER" },
        params: { credentialId },
      });
    // Neither an unknown id nor another value of the credential finds a row.
    const { payload } = parseCompactJwt(first.credential.split("~")[0]!);
    const index = (payload as { status: { status_list: { idx: number } } }).status.status_list.idx;
    for (const id of [crypto.randomUUID(), String(index), MARKERS.name])
      expect([400, 404]).toContain((await revoke(id)).status);
    expect(await check(first.credential)).toMatchObject({ ok: true });

    expect((await revoke(first.credentialId)).status).toBe(200);
    expect(await check(first.credential)).toMatchObject({ ok: false, code: "CREDENTIAL_REVOKED" });
    expect(await check(second.credential)).toMatchObject({ ok: true });
    const { items } = AttestationsResponse.parse(
      await (await call(attestationsRoute, "/x", { cookie })).json(),
    );
    const state = (id: string) => items.find((i) => i.credentialId === id)!.state;
    expect([state(first.credentialId), state(second.credentialId)]).toEqual(["REVOKED", "ISSUED"]);
  });
});
