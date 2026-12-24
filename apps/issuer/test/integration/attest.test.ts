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
import {
  drawMarksheet,
  importKeys,
  makeCertificate,
  signPdf,
} from "../../../../packages/attest/scripts/marksheet-pdf";
import {
  DEGREE,
  DEGREE_CELLS,
  INCOME,
  LICENCE,
  LICENCE_CELLS,
  type Cell,
} from "../../../../packages/attest/scripts/locker-pages";
import { signQr } from "../../../../packages/attest/scripts/marksheet-qr";
import { GET as metadataRoute } from "@/app/.well-known/jwt-vc-issuer/route";
import { POST as aadhaarRoute } from "@/app/api/v1/attest/aadhaar-qr/route";
import { POST as marksheetRoute } from "@/app/api/v1/attest/marksheet-pdf/route";
import { POST as signedQrRoute } from "@/app/api/v1/attest/signed-qr/route";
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
  pdfRoots: () => [{ id: "demo-root", evidence: "TEST", raw: pdfRoot.raw }],
  qrIssuers: () => [
    { kid: "unit", label: "Unit board", board: "Unit State Board", evidence: "TEST", key: publicKey },
  ],
}));
const pdfRoot = vi.hoisted(() => ({ raw: new Uint8Array() }));
const verifier = vi.hoisted(() => ({ spy: vi.fn(), pdfSpy: vi.fn() }));
vi.mock("@proofpass/attest", async (original) => {
  const real = await original<typeof import("@proofpass/attest")>();
  verifier.spy.mockImplementation(real.verifyAadhaarQr);
  verifier.pdfSpy.mockImplementation(real.verifyDocumentPdf);
  return { ...real, verifyAadhaarQr: verifier.spy, verifyDocumentPdf: verifier.pdfSpy };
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

const MARKSHEET = {
  name: "Zyxmarker Marksheetholder",
  exam: "Secondary School Certificate (Class X)",
  year: "1987",
  percentage: "63.27%",
};
/** Signed by the allow-listed demo board under a root of this test. */
let genuinePdf: Uint8Array<ArrayBuffer>;
/** The same page, signed by others and in other formats (DV-68). */
let signedAs: Record<
  "oldFormat" | "company" | "lost" | "person" | "expired" | "outside",
  Uint8Array<ArrayBuffer>
>;
/** A page with the signature of the test locker (DV-65). */
let lockerPdf: (page: string[] | Cell[]) => Promise<Uint8Array<ArrayBuffer>>;
async function createPdf() {
  const newKeys = () => {
    const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
    return importKeys(pair.privateKey.export({ type: "pkcs8", format: "der" }));
  };
  const root = await makeCertificate({ commonName: "Root", serial: 1, keys: await newKeys(), ca: true });
  pdfRoot.raw = new Uint8Array(root.certificate.toSchema().toBER(false));
  const board = await makeCertificate({
    organisation: "Demo State Board",
    commonName: "Demo State Board Document Signer",
    serial: 2,
    keys: await newKeys(),
    issuer: root,
  });
  genuinePdf = new Uint8Array(await signPdf(await drawMarksheet(MARKSHEET), board));
  const draw = () => drawMarksheet(MARKSHEET);
  const cert = async (commonName: string, organisation?: string, issuer = root) =>
    makeCertificate({
      organisation,
      commonName,
      serial: 9,
      keys: await newKeys(),
      issuer,
      issuerAddress: "http://example.test/quux-sub-ca.cer",
    });
  const unknownCa = await makeCertificate({
    commonName: "Quuxmarker Sub-CA",
    serial: 5,
    keys: await newKeys(),
    ca: true,
  });
  // Ended today, like the certificate of a genuine file.
  const ended = await makeCertificate({
    organisation: "Demo State Board",
    commonName: "DS Demo State Board 0",
    serial: 6,
    keys: await newKeys(),
    issuer: root,
    from: "2026-01-02T00:00:00Z",
    to: "2026-02-11T07:57:28Z",
  });
  const pdf = async (...args: Parameters<typeof signPdf>) => new Uint8Array(await signPdf(...args));
  signedAs = {
    oldFormat: await pdf(await draw(), board, { subFilter: "adbe.x509.rsa_sha1" }),
    company: await pdf(await draw(), await cert("DS Vexmarker Trading 1", "Vexmarker Trading")),
    lost: await pdf(await draw(), await cert("DS Vexmarker 2", "Vexmarker Trading", unknownCa)),
    person: await pdf(await draw(), await cert("Zyxmarker Person", "Personal")),
    expired: await pdf(await draw(), ended, { signingTime: new Date("2026-02-01T06:00:00Z") }),
    outside: await pdf(await draw(), ended, { signingTime: new Date("2026-03-01T06:00:00Z") }),
  };
  const locker = await makeCertificate({
    organisation: "ProofPass Test Locker",
    commonName: "ProofPass Test Locker Document Signer",
    serial: 3,
    keys: await newKeys(),
    issuer: root,
  });
  lockerPdf = async (page) => {
    const text = typeof page[0] === "string" ? { lines: page as string[] } : { cells: page as Cell[] };
    return new Uint8Array(await signPdf(await drawMarksheet(text), locker));
  };
}

const setKind = (kind: string) => {
  process.env.ISSUER_KIND = kind;
  resetEnv();
};
let holder: JWK;
beforeAll(async () => {
  await prepare();
  holder = (await generateP256()).privateJwk;
  await createPdf();
  setKind("BRIDGE");
});
afterAll(async () => {
  setKind("COLLEGE");
  await closeDb();
});
beforeEach(async () => {
  await clearRateLimits();
  verifier.spy.mockClear();
  verifier.pdfSpy.mockClear();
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

interface Upload {
  pdf?: Uint8Array<ArrayBuffer>;
  type?: string;
  name?: string;
  proof?: string | null;
  consent?: string | null;
  extra?: [string, string];
}
async function upload(over: Upload = {}) {
  const form = new FormData();
  const proof = over.proof === undefined ? await prove() : over.proof;
  if (proof !== null) form.append("proof", proof);
  if (over.consent !== null) form.append("consent", over.consent ?? "true");
  if (over.extra) form.append(...over.extra);
  const file = new Blob([over.pdf ?? genuinePdf], { type: over.type ?? "application/pdf" });
  form.append("file", file, over.name ?? "Zyxmarker file.pdf");
  return call(marksheetRoute, "/api/v1/attest/marksheet-pdf", { body: form, origin: PLATFORM });
}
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

  it("a marksheet: minted, changed, and a failure inside the check", async () => {
    const written: string[] = [];
    const capture = (chunk: unknown) => (written.push(String(chunk)), true);
    const spies = [
      vi.spyOn(process.stdout, "write").mockImplementation(capture as never),
      vi.spyOn(process.stderr, "write").mockImplementation(capture as never),
      ...(["log", "info", "warn", "error"] as const).map((m) =>
        vi.spyOn(console, m).mockImplementation((...a) => void written.push(a.map(String).join(" "))),
      ),
    ];
    let responses: Response[];
    try {
      const changed = Uint8Array.from(genuinePdf);
      changed[900]! ^= 1;
      responses = [await upload(), await upload({ pdf: changed })];
      verifier.pdfSpy.mockImplementationOnce(() => {
        throw new Error(`failed for ${MARKSHEET.name}`);
      });
      responses.push(await upload());
    } finally {
      for (const s of spies) s.mockRestore();
    }
    expect(responses.map((r) => r.status)).toEqual([200, 200, 500]);
    const minted = AttestResponse.parse(await responses[0]!.json());
    expect(AttestResponse.parse(await responses[1]!.json())).toMatchObject({
      minted: false,
      reason: "DIGEST_MISMATCH",
    });
    if (!minted.minted) throw new Error(minted.reason);
    expect(minted).toMatchObject({ vct: VCT.MARKSHEET, evidence: "TEST" });
    const days = (Date.parse(minted.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(363.9);
    expect(days).toBeLessThanOrEqual(365);

    const stored = await dump();
    const logged = written.join("\n");
    expect(stored).toContain(minted.credentialId);
    expect(stored).toContain("MARKSHEET_PDF");
    expect(logged).toContain("unhandled_error");
    const forbidden = [...Object.values(MARKSHEET), "Zyxmarker", "%PDF-"];
    for (const value of [...forbidden, ...minted.credential.split("~").filter(Boolean)]) {
      expect(stored.includes(value), `stored: ${value.slice(0, 30)}`).toBe(false);
      expect(logged.includes(value), `logged: ${value.slice(0, 30)}`).toBe(false);
    }
  });

  it("TI-33 a certificate that ended after the signature: accepted, and the answer says so", async () => {
    const send = async (pdf: Uint8Array<ArrayBuffer>) =>
      AttestResponse.parse(await (await upload({ pdf })).json());
    const dates = { validFrom: "2026-01-02", validTo: "2026-02-11" };
    expect(await send(signedAs.expired)).toMatchObject({
      minted: true,
      vct: VCT.MARKSHEET,
      signature: { signedOn: "2026-02-01", ...dates, state: "EXPIRED_SINCE" },
    });
    expect(await send(signedAs.outside)).toEqual({
      minted: false,
      verdict: "UNTRUSTED_OR_UNSIGNED",
      reason: "CHAIN_NOT_TRUSTED",
      evidence: null,
      signerLabel: null,
      signature: { signedOn: "2026-03-01", ...dates, state: "NOT_VALID_WHEN_SIGNED" },
    });
    const stored = await dump();
    for (const value of ["2026-02-11", "2026-03-01"]) expect(stored.includes(value), value).toBe(false);
  });

  it("TI-32 other formats and signers: the database keeps no name; the log only what our lists miss", async () => {
    const written: string[] = [];
    const spies = [
      vi.spyOn(process.stdout, "write").mockImplementation(((chunk: unknown) => {
        written.push(String(chunk));
        return true;
      }) as never),
      ...(["log", "info", "warn", "error"] as const).map((m) =>
        vi.spyOn(console, m).mockImplementation((...a) => void written.push(a.map(String).join(" "))),
      ),
    ];
    const send = async (pdf: Uint8Array<ArrayBuffer>) =>
      AttestResponse.parse(await (await upload({ pdf })).json());
    let answers: AttestResponse[];
    try {
      answers = [
        await send(signedAs.oldFormat),
        await send(signedAs.company),
        await send(signedAs.lost),
        await send(signedAs.person),
      ];
    } finally {
      for (const s of spies) s.mockRestore();
    }
    const [oldFormat, company, lost, person] = answers;
    expect(oldFormat).toMatchObject({ minted: true, vct: VCT.MARKSHEET });
    expect(company).toMatchObject({
      minted: true,
      vct: VCT.SIGNED_DOCUMENT,
      signerLabel: "Vexmarker Trading",
    });
    // No fact of the page is in the credential of a signer that we do not know.
    if (!company!.minted) throw new Error("not minted");
    const claims = company!.credential
      .split("~")
      .slice(1, -1)
      .map((d) => JSON.parse(Buffer.from(d, "base64url").toString()) as [string, string, unknown]);
    expect(Object.fromEntries(claims.map(([, name, value]) => [name, value]))).toEqual({
      signedBy: "Vexmarker Trading",
      issuerRecognised: false,
      trustRoot: "Root",
      signedOn: "2026-06-01",
    });
    expect(lost).toEqual({
      minted: false,
      verdict: "UNTRUSTED_OR_UNSIGNED",
      reason: "CHAIN_NOT_TRUSTED",
      evidence: null,
      signerLabel: null,
      detail: "Quuxmarker Sub-CA",
    });
    expect(person).toEqual({
      minted: false,
      verdict: "UNTRUSTED_OR_UNSIGNED",
      reason: "SIGNER_NOT_ALLOWLISTED",
      evidence: null,
      signerLabel: null,
    });
    const stored = await dump();
    const logged = written.join("\n");
    expect(stored).toContain(company!.credentialId);
    for (const value of [...Object.values(MARKSHEET), "Zyxmarker", "Vexmarker", "Quuxmarker"])
      expect(stored.includes(value), value).toBe(false);
    for (const value of [...Object.values(MARKSHEET), "Zyxmarker", "%PDF-"])
      expect(logged.includes(value), value).toBe(false);
    // An organisation and two authorities, so that they can be added (DV-73).
    const lines = logged
      .split("\n")
      .filter((l) => /_not_in_/.test(l))
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(lines).toEqual([
      expect.objectContaining({
        event: "signer_not_in_list",
        organisation: "Vexmarker Trading",
        issuer: "Root",
      }),
      expect.objectContaining({
        event: "authority_not_in_store",
        issuer: "Quuxmarker Sub-CA",
        issuerUrl: "http://example.test/quux-sub-ca.cer",
      }),
    ]);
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

describe("TI-26 marksheet upload", () => {
  const refused = async (over: Upload, code: string, status = 400) => {
    const res = await upload(over);
    expect([res.status, await errorCode(res)]).toEqual([status, code]);
    expect(verifier.pdfSpy).not.toHaveBeenCalled();
  };
  it("the proof comes before the document", async () => {
    await refused({ proof: await prove({ nonce: "A".repeat(43) }) }, "BAD_PROOF");
    await refused({ proof: await prove({ audience: "http://localhost:3999" }) }, "BAD_PROOF");
    await refused({ proof: null }, "BAD_PROOF");
    await refused({ proof: "" }, "BAD_PROOF");
  });
  it("consent, and no other or repeated part", async () => {
    await refused({ consent: "false" }, "VALIDATION_FAILED");
    await refused({ consent: null }, "VALIDATION_FAILED");
    await refused({ extra: ["note", "x"] }, "VALIDATION_FAILED");
    await refused({ extra: ["consent", "true"] }, "VALIDATION_FAILED");
    await refused({ extra: ["file", "x"] }, "VALIDATION_FAILED");
  });
  it("at most 5,000,000 bytes, and only a PDF", async () => {
    const large = (size: number) => {
      const pdf = new Uint8Array(size);
      pdf.set(Buffer.from("%PDF-"));
      return pdf;
    };
    await refused({ pdf: large(5_000_001) }, "PAYLOAD_TOO_LARGE", 413);
    await refused({ pdf: large(6_000_000) }, "PAYLOAD_TOO_LARGE", 413);
    await refused({ type: "image/png" }, "UNSUPPORTED_MEDIA_TYPE", 415);
    await refused({ pdf: new Uint8Array(Buffer.from("GIF89a %PDF-")) }, "UNSUPPORTED_MEDIA_TYPE", 415);
    await refused({ pdf: new Uint8Array() }, "UNSUPPORTED_MEDIA_TYPE", 415);
    await clearRateLimits();
    const json = await call(marksheetRoute, "/x", { body: {}, origin: PLATFORM });
    expect(json.status).toBe(415);
    const broken = await call(marksheetRoute, "/x", {
      body: {},
      origin: PLATFORM,
      headers: { "content-type": "multipart/form-data; boundary=x" },
    });
    expect(await errorCode(broken)).toBe("VALIDATION_FAILED");
    // Exactly the limit is read and checked.
    expect((await upload({ pdf: large(5_000_000) })).status).toBe(200);
  });
  it("TI-35 the same bytes give the same result under any name and type", async () => {
    const result = async (over: Upload) => {
      const r = AttestResponse.parse(await (await upload(over)).json());
      if (!r.minted) throw new Error(r.reason);
      const received = verifier.pdfSpy.mock.lastCall![0] as Uint8Array;
      expect(received.length).toBe(genuinePdf.length);
      return { vct: r.vct, evidence: r.evidence, signerLabel: r.signerLabel, reason: r.reason };
    };
    const original = await result({});
    for (const [name, type] of [
      ["DOC-20261224-WA0003.pdf", "application/pdf"],
      ["12th (1).pdf", "application/octet-stream"],
      ["12th.pdf.pdf", ""],
      ["DOC-20261224-WA0003", "application/octet-stream"],
      ["12th", ""],
      ["12th.bin", "binary/octet-stream"],
    ] as const) {
      await clearRateLimits();
      expect(await result({ name, type })).toEqual(original);
    }
  });
  it("overwrites the file in memory when it has answered", async () => {
    await upload();
    const [pdf] = verifier.pdfSpy.mock.calls[0]! as [Uint8Array];
    expect(pdf.length).toBe(genuinePdf.length);
    expect(pdf.every((b) => b === 0)).toBe(true);
  });
});

const signedQr = (body: unknown) =>
  call(signedQrRoute, "/api/v1/attest/signed-qr", { body, origin: PLATFORM });

describe("TI-30 other documents (DV-65)", () => {
  const mint = async (lines: string[] | Cell[]) => {
    const r = AttestResponse.parse(await (await upload({ pdf: await lockerPdf(lines) })).json());
    if (!r.minted) throw new Error(r.reason);
    const { payload } = parseCompactJwt(r.credential.split("~")[0]!);
    expect(payload).toMatchObject({ iss: ISSUER, vct: r.vct, pp_evidence: "TEST" });
    expect(new Date((payload as { exp: number }).exp * 1000).toISOString()).toBe(r.expiresAt);
    return r;
  };
  it("mints the type that the document has and stores only that type", async () => {
    const person = "Zyxmarker Documentholder";
    const degree = DEGREE.map((l) =>
      l.replace("Demo Holder One", person).replace("Computer", "Marine"),
    );
    const income = INCOME.map((l) => l.replace("Demo Holder Two", person));
    const minted = [await mint(degree), await mint(LICENCE), await mint(income)];
    expect(minted.map((m) => m.vct)).toEqual([
      VCT.DEGREE_CERTIFICATE,
      VCT.DRIVING_LICENCE,
      VCT.DIGILOCKER_DOCUMENT,
    ]);
    const cookie = await adminCookie();
    const { items } = AttestationsResponse.parse(
      await (await call(attestationsRoute, "/x", { cookie })).json(),
    );
    for (const { credentialId, vct } of minted)
      expect(items.find((i) => i.credentialId === credentialId)?.vct).toBe(vct);
    const stored = await dump();
    for (const value of ["Zyxmarker", "Income certificate", "Marine Engineering", "2041-08-14"])
      expect(stored.includes(value), value).toBe(false);
  });
  it("TI-34 numbers, addresses and parents of a paper are in no credential, log or row (DV-77)", async () => {
    const written: string[] = [];
    const spies = [
      vi.spyOn(process.stdout, "write").mockImplementation(((chunk: unknown) => {
        written.push(String(chunk));
        return true;
      }) as never),
      ...(["log", "info", "warn", "error"] as const).map((m) =>
        vi.spyOn(console, m).mockImplementation((...a) => void written.push(a.map(String).join(" "))),
      ),
    ];
    const other = (cells: Cell[], from: string, to: string) =>
      cells.map(([x, y, text]): Cell => [x, y, text.replace(from, to)]);
    const until = (day: string) => other(LICENCE_CELLS, "15-03-2045", day);
    const degree = other(DEGREE_CELLS, "000000000000", "909090909090");
    let minted: Awaited<ReturnType<typeof mint>>[];
    try {
      minted = [
        await mint(LICENCE_CELLS),
        await mint(until("15-03-2024")),
        await mint(degree),
        await mint(other(degree, "DEMO STATE UNIVERSITY", "DEMO TRAINING CENTRE")),
        await mint(["A PAPER"]),
      ];
    } finally {
      for (const s of spies) s.mockRestore();
    }
    expect(minted.map((m) => [m.vct, m.incomplete])).toEqual([
      [VCT.DRIVING_LICENCE, undefined],
      [VCT.SIGNED_DOCUMENT, ["LICENCE_NOT_VALID"]],
      [VCT.DEGREE_CERTIFICATE, undefined],
      [VCT.SIGNED_DOCUMENT, ["UNIVERSITY"]],
      [VCT.SIGNED_DOCUMENT, ["PAGE"]],
    ]);
    const disclosed = minted
      .flatMap((m) => m.credential.split("~").slice(1, -1))
      .map((d) => Buffer.from(d, "base64url").toString())
      .join("\n");
    const kept = [disclosed, await dump(), written.join("\n")];
    for (const secret of ["MH00", "20230000001", "DEMO0001", "909090909090", "CONV-00", "DEMO ROAD", "DEMO PARENT", "400000", "2005", "O+"])
      expect([secret, kept.map((text) => text.includes(secret))]).toEqual([
        secret,
        [false, false, false],
      ]);
    for (const text of kept.slice(1))
      for (const value of ["DEMO HOLDER", "DEMO STATE UNIVERSITY", "RTO, DEMOPUR"])
        expect([value, text.includes(value)]).toEqual([value, false]);
  });
  it("a licence credential holds the claims of its policy, and ends with the licence (DV-73)", async () => {
    const valid = await mint(LICENCE);
    const claimsIn = (r: typeof valid) =>
      Object.fromEntries(
        r.credential
          .split("~")
          .slice(1, -1)
          .map(
            (d) =>
              (JSON.parse(Buffer.from(d, "base64url").toString()) as unknown[]).slice(1) as [
                string,
                unknown,
              ],
          ),
      );
    expect(claimsIn(valid)).toEqual({
      ageOver18: true,
      ageOver21: true,
      licenceValid: true,
      licenceStatus: "ACTIVE",
      validUntil: "2041-08-14",
      name: "Demo Holder One",
    });
    const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const [y, m, d] = soon.split("-");
    const ending = await mint(LICENCE.map((l) => l.replace("14-08-2041", `${d}-${m}-${y}`)));
    expect(ending.expiresAt).toBe(`${soon}T18:30:00.000Z`);
    // A page that we cannot read in full gives what is clear, and says what is not (DV-77).
    const unclear = await mint(LICENCE.map((l) => l.replace("ACTIVE", "UNDER REVIEW")));
    expect(unclear.incomplete).toEqual(["LICENCE_STATUS"]);
    expect(claimsIn(unclear)).toEqual({
      signedBy: "ProofPass Test Locker",
      issuerRecognised: true,
      trustRoot: "Root",
      signedOn: "2026-06-01",
      documentType: "Driving licence",
      holderName: "Demo Holder One",
      documentDate: "2020-10-01",
    });
  });
});

describe("TI-30 signed QR code of a marksheet (F-30)", () => {
  const FIELDS = {
    name: MARKSHEET.name,
    exam: "Higher Secondary Certificate",
    level: "CLASS_12",
    year: "2025",
    result: "PASS",
  };
  it("mints for a genuine code only, and stores nothing of it", async () => {
    const payload = signQr(FIELDS, privateKey, "unit");
    const send = async (text: string) =>
      AttestResponse.parse(
        await (await signedQr({ payload: text, proof: await prove(), consent: true })).json(),
      );
    expect(await send(payload)).toMatchObject({ minted: true, vct: VCT.MARKSHEET, evidence: "TEST" });
    expect(await send(signQr(FIELDS, stranger, "unit"))).toMatchObject({ reason: "DIGEST_MISMATCH" });
    expect(await send("https://board.example/verify")).toMatchObject({ reason: "NO_SIGNATURE" });
    const stored = await dump();
    expect(stored).toContain("SIGNED_QR");
    for (const value of ["Zyxmarker", "board.example", payload.slice(0, 60), payload.slice(-40)])
      expect(stored.includes(value), value.slice(0, 20)).toBe(false);
  });
  it("needs a proof and consent", async () => {
    const payload = signQr(FIELDS, privateKey, "unit");
    expect(await errorCode(await signedQr({ payload, consent: true }))).toBe("BAD_PROOF");
    const proof = await prove();
    expect(await errorCode(await signedQr({ payload, proof }))).toBe("VALIDATION_FAILED");
    const long = { payload: "x".repeat(8193), proof, consent: true };
    expect(await errorCode(await signedQr(long))).toBe("VALIDATION_FAILED");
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
        await signedQr({ payload: "x", proof: "x", consent: true }),
        await upload({ proof: "x" }),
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
