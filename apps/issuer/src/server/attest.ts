/**
 * Document attestation of the bridge (SPEC §8.1.9, §9.26 to §9.28). Everything read from a document lives
 * only in memory during the request: no claim value, document text or hash is stored or logged.
 */
import { randomInt } from "node:crypto";
import {
  expiryOf,
  issueSdJwtVc,
  parseCompactJwt,
  SdJwtError,
  STATUS_LIST_SIZE,
  VCT,
  verifyPopJwt,
  type ClaimValue,
  type Evidence,
  type JWK,
} from "@proofpass/core";
import {
  signerFacts,
  verifyAadhaarQr,
  verifyDocumentPdf,
  verifySignedQr,
  type AadhaarResult,
  type DocumentResult,
  type DocumentVct,
  type SignerFacts,
} from "@proofpass/attest";
import type {
  AttestAadhaarRequest,
  AttestationsResponse,
  AttestResponse,
  AttestSignedQrRequest,
  Incomplete,
  SignatureDates,
} from "@proofpass/core/api/bridge";
import type { CredentialStatusRequest, CredentialStatusResponse } from "@proofpass/core/api/issuer";
import { desc, eq, sql } from "drizzle-orm";
import { db, type Tx } from "@/db/client";
import { attestedCredentials, statusLists } from "@/db/schema";
import { env } from "@/env";
import { aadhaarAnchors, pdfRoots, qrIssuers } from "./anchors";
import { isFreshAttestNonce } from "./attest-nonce";
import { audit } from "./audit";
import { TRANSITIONS } from "./credentials";
import { ApiError } from "./http";
import { getCurrentSigningKey } from "./keys";
import { log } from "./log";
import { setCredentialStatus } from "./status-lists";

const PAGE = 50;

/** The nonce a proof claims to use; not trusted until `verifyPopJwt` has checked the signature. */
function claimedNonce(proof: string): string | null {
  try {
    const { nonce } = parseCompactJwt(proof).payload;
    return typeof nonce === "string" ? nonce : null;
  } catch {
    return null;
  }
}

/** Proof of possession with a nonce of this bridge; returns the holder key (SPEC §5.9). */
async function verifyHolder(proof: string, now: number): Promise<JWK> {
  const nonce = claimedNonce(proof);
  if (nonce === null || !isFreshAttestNonce(nonce)) throw new ApiError("BAD_PROOF");
  return verifyPopJwt(proof, { audience: env().ISSUER_ORIGIN, nonce, now }).catch((e: unknown) => {
    throw e instanceof SdJwtError ? new ApiError("BAD_PROOF") : e;
  });
}

/** Random free status index; the index is unique in the one status list of this deployment. */
async function insertRow(tx: Tx, vct: DocumentVct, expiresAt: Date) {
  for (let i = 0; i < 50; i++) {
    const [row] = await tx
      .insert(attestedCredentials)
      .values({ vct, state: "ISSUED", statusIndex: randomInt(0, STATUS_LIST_SIZE), expiresAt })
      .onConflictDoNothing({ target: attestedCredentials.statusIndex })
      .returning({ id: attestedCredentials.credentialId, index: attestedCredentials.statusIndex });
    if (row) return row;
  }
  log.error("status_list_full");
  throw new ApiError("STATUS_LIST_FULL");
}

/** One transaction: status row without claims, credential, audit entry. */
async function mint(input: {
  vct: DocumentVct;
  claims: Record<string, ClaimValue>;
  evidence: Evidence;
  signerLabel: string;
  /** Seconds since epoch: the document itself ends then. */
  notAfter?: number;
  signature?: SignatureDates;
  incomplete?: Incomplete[];
  holder: JWK;
  now: number;
}): Promise<AttestResponse> {
  const { vct, evidence, notAfter, signature, incomplete, now } = input;
  const { kid, privateJwk } = await getCurrentSigningKey();
  // The same moment as `exp` of the credential (§5.3).
  const expiresAt = new Date(expiryOf(vct, now, notAfter) * 1000);
  return db().transaction(async (tx) => {
    const [list] = await tx.select({ uri: statusLists.uri }).from(statusLists).limit(1);
    if (!list) throw new Error("status list is missing");
    const row = await insertRow(tx, vct, expiresAt);
    const credential = await issueSdJwtVc({
      issuer: env().ISSUER_ORIGIN,
      vct,
      claims: input.claims,
      holderPublicJwk: input.holder,
      statusIdx: row.index,
      statusUri: list.uri,
      issuerPrivateJwk: privateJwk,
      issuerKid: kid,
      now,
      evidence,
      notAfter,
    });
    await audit(
      { actorId: null, action: "DOCUMENT_ATTESTED", target: row.id, details: { vct, evidence } },
      tx,
    );
    return {
      minted: true,
      verdict: "CRYPTO_VERIFIED",
      reason: "OK",
      evidence,
      signerLabel: input.signerLabel,
      vct,
      credentialId: row.id,
      credential,
      expiresAt: expiresAt.toISOString(),
      ...(signature ? { signature } : {}),
      ...(incomplete ? { incomplete } : {}),
    };
  });
}

const datesOf = (facts: SignerFacts): SignatureDates => ({
  signedOn: facts.signedOn,
  validFrom: facts.validFrom,
  validTo: facts.validTo,
  state: !facts.validWhenSigned
    ? "NOT_VALID_WHEN_SIGNED"
    : facts.expiredSince
      ? "EXPIRED_SINCE"
      : "VALID",
});

/** Names that are missing in our lists, so that they can be added: an organisation and authorities only. */
function logUnknown(result: DocumentResult, facts: SignerFacts | null) {
  if ("claims" in result) {
    if (result.vct === VCT.SIGNED_DOCUMENT && !result.claims.issuerRecognised)
      log.info("signer_not_in_list", {
        organisation: result.claims.signedBy,
        issuer: facts?.issuer ?? null,
      });
  } else if (result.reason === "CHAIN_NOT_TRUSTED" && result.detail)
    log.info("authority_not_in_store", {
      issuer: result.detail,
      issuerUrl: result.issuerAddress ?? null,
    });
}

/** Credential for `OK`; a rejected document is a normal answer. */
async function answer(
  kind: "AADHAAR_QR" | "MARKSHEET_PDF" | "SIGNED_QR",
  result: AadhaarResult | DocumentResult,
  holder: JWK,
  now: number,
  facts: SignerFacts | null = null,
): Promise<AttestResponse> {
  if ("claims" in result)
    return mint({
      vct: "vct" in result ? result.vct : VCT.AADHAAR_QR,
      claims: { ...result.claims },
      notAfter: "notAfter" in result ? result.notAfter : undefined,
      signature: facts ? datesOf(facts) : undefined,
      incomplete: "incomplete" in result ? result.incomplete : undefined,
      evidence: result.evidence,
      signerLabel: result.signerLabel,
      holder,
      now,
    });
  const { verdict, reason, evidence, signerLabel } = result;
  // `detail` names an authority or a format for the person who sent the file. It is not stored.
  const detail = "detail" in result ? result.detail : undefined;
  await audit({ actorId: null, action: "DOCUMENT_REJECTED", details: { kind, verdict, reason } });
  const outside = reason === "CHAIN_NOT_TRUSTED" && facts && !facts.validWhenSigned;
  return {
    minted: false,
    verdict,
    reason,
    evidence,
    signerLabel,
    ...(detail ? { detail } : {}),
    ...(outside ? { signature: datesOf(facts) } : {}),
  };
}

/** The proof is checked before the document (S-30). */
export async function attestAadhaarQr(body: AttestAadhaarRequest): Promise<AttestResponse> {
  const now = Math.floor(Date.now() / 1000);
  const holder = await verifyHolder(body.proof, now);
  await getCurrentSigningKey();
  return answer("AADHAAR_QR", verifyAadhaarQr(body.qr, aadhaarAnchors()), holder, now);
}

/** The signed QR code of a marksheet (F-30, SPEC §9.28). */
export async function attestSignedQr(body: AttestSignedQrRequest): Promise<AttestResponse> {
  const now = Math.floor(Date.now() / 1000);
  const holder = await verifyHolder(body.proof, now);
  await getCurrentSigningKey();
  return answer("SIGNED_QR", verifySignedQr(body.payload, qrIssuers()), holder, now);
}

/** Any signed PDF; its signer decides what it can be (SPEC §9.27, DV-65). The bytes of the file are erased before the answer is sent. */
export async function attestMarksheetPdf(pdf: Uint8Array, proof: string): Promise<AttestResponse> {
  try {
    const now = Math.floor(Date.now() / 1000);
    const holder = await verifyHolder(proof, now);
    await getCurrentSigningKey();
    const result = await verifyDocumentPdf(pdf, pdfRoots());
    const facts = await signerFacts(pdf);
    logUnknown(result, facts);
    return await answer("MARKSHEET_PDF", result, holder, now, facts);
  } finally {
    pdf.fill(0);
  }
}

export async function listAttestations(cursor?: string): Promise<AttestationsResponse> {
  // JSON times have milliseconds, the column has microseconds.
  const createdMs = sql`date_trunc('milliseconds', ${attestedCredentials.createdAt})`;
  const rows = await db()
    .select()
    .from(attestedCredentials)
    .where(cursor ? sql`${createdMs} < ${cursor}::timestamptz` : undefined)
    .orderBy(desc(attestedCredentials.createdAt))
    .limit(PAGE + 1);
  const items = rows.slice(0, PAGE);
  return {
    items: items.map((r) => ({
      credentialId: r.credentialId,
      vct: r.vct as DocumentVct,
      statusIndex: r.statusIndex,
      state: r.state,
      anchorTx: r.anchorTx,
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
    })),
    nextCursor: rows.length > PAGE ? items.at(-1)!.createdAt.toISOString() : null,
  };
}

/** Same algorithm as a college credential (SPEC §9.12); the reason is kept in the audit log only. */
export async function changeAttestationStatus(
  adminId: string,
  id: string,
  body: CredentialStatusRequest,
): Promise<CredentialStatusResponse> {
  const { from, to, action } = TRANSITIONS[body.action];
  return db().transaction(async (tx) => {
    const byId = eq(attestedCredentials.credentialId, id);
    const [row] = await tx.select().from(attestedCredentials).where(byId).for("update");
    if (!row) throw new ApiError("NOT_FOUND");
    if (!(from as readonly string[]).includes(row.state)) throw new ApiError("INVALID_TRANSITION");
    const [list] = await tx.select({ id: statusLists.id }).from(statusLists).limit(1);
    const { version, anchorTx } = await setCredentialStatus(tx, list!.id, row.statusIndex, to);
    await tx
      .update(attestedCredentials)
      .set({
        state: to,
        updatedAt: sql`now()`,
        ...(to === "REVOKED" ? { revokedAt: sql`now()` } : {}),
        ...(anchorTx ? { anchorTx } : {}),
      })
      .where(byId);
    await audit(
      {
        actorId: adminId,
        action,
        target: id,
        details: {
          ...(to === "REVOKED" ? { reason: body.reason } : {}),
          ...(anchorTx ? { tx: anchorTx } : {}),
        },
      },
      tx,
    );
    return { state: to, statusListVersion: version, anchorTx };
  });
}
