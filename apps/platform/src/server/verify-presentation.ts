/**
 * Verification of a presentation (SPEC §5.6 and §9.11). The cryptographic steps are in core; this
 * file supplies the issuer, chain and status lookups and owns the request state.
 */
import {
  checkStatusAndClaims,
  getStatus,
  issuerIdHash,
  kidToBytes32,
  listIdHash,
  outcomeForCode,
  parseCompactJwt,
  rejected,
  sha256Hex,
  unable,
  verifyPresentationCore,
  type CredentialPayload,
  type JWK,
  type VerificationCode,
  type VerificationRequest,
  type VerifyDeps,
  type VerifyFailure,
} from "@proofpass/core";
import type { PresentationResponse } from "@proofpass/core/api/platform";
import { verifyStatusListToken } from "@proofpass/core/status/token";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { issuers, verificationRequests as r, verifiers } from "@/db/schema";
import { env } from "@/env";
import { registryReader } from "./chain";
import { checksForFinal } from "./checks";
import { ApiError } from "./http";
import { fetchIssuerMetadata, usableKey } from "./issuer-metadata";
import { errorFields, log } from "./log";
import { addEvent, closedError, isOpen, loadRequest, returnTo, type RequestRow } from "./requests";
import { safeFetch, SafeFetchError } from "./safe-fetch";

const MAX_ATTEMPTS = 3;
type IssuerRow = typeof issuers.$inferSelect;

const now = () => Math.floor(Date.now() / 1000);

/** Decoded status lists by URI, only when STATUS_CACHE_SECONDS > 0. */
const statusCache = new Map<string, { bytes: Uint8Array; until: number }>();

/** Lookups for one presentation. The issuer row is read once, before any network call. */
class Lookups {
  private readonly rows = new Map<string, Promise<IssuerRow | undefined>>();

  issuer(iss: string): Promise<IssuerRow | undefined> {
    let row = this.rows.get(iss);
    if (!row) {
      row = db()
        .select()
        .from(issuers)
        .where(and(eq(issuers.origin, iss), eq(issuers.state, "ACTIVE")))
        .then((found) => found[0]);
      this.rows.set(iss, row);
    }
    return row;
  }

  /** Steps 5 to 8. `signedAt` is the `iat` of the JWT that the key signed. */
  async key(
    iss: string,
    kid: string,
    signedAt: number,
  ): Promise<{ ok: true; publicJwk: JWK } | VerifyFailure> {
    // 5: our database decides before anything is fetched from `iss`.
    const row = await this.issuer(iss);
    if (!row) return rejected("ISSUER_NOT_REGISTERED");

    // 6
    const id = issuerIdHash(iss);
    const chain = registryReader();
    try {
      const onchain = await chain.getIssuer(id);
      if (!onchain.exists || !onchain.active || onchain.metadataUri !== row.metadataUri)
        return rejected("ISSUER_INACTIVE_ONCHAIN");
    } catch (e) {
      log.warn("chain_read_failed", errorFields(e));
      return unable("CHAIN_UNAVAILABLE");
    }

    // 7
    let publicJwk: JWK | undefined;
    try {
      const metadata = await fetchIssuerMetadata(iss, row.metadataUri);
      const listed = metadata.keys.find((k) => k.kid === kid);
      const key = listed && metadata.issuer === iss ? await usableKey(listed) : null;
      publicJwk = key?.jwk;
    } catch (e) {
      if (e instanceof SafeFetchError && e.code === "SAFE_FETCH_BLOCKED")
        return rejected("ISSUER_URL_NOT_REGISTERED");
      return unable("ISSUER_METADATA_UNAVAILABLE");
    }
    if (!publicJwk) return rejected("UNKNOWN_SIGNING_KEY");

    // 8
    try {
      const { state, retiredAt } = await chain.getKey(id, kidToBytes32(kid));
      const authorised = state === "ACTIVE" || (state === "RETIRED" && signedAt < Number(retiredAt));
      if (!authorised) return rejected("SIGNING_KEY_NOT_AUTHORISED");
    } catch (e) {
      log.warn("chain_read_failed", errorFields(e));
      return unable("CHAIN_UNAVAILABLE");
    }
    return { ok: true, publicJwk };
  }

  /** §5.7.4. The caller (core, step 19) has checked that `uri` belongs to `iss`. */
  async status(
    iss: string,
    uri: string,
    idx: number,
  ): Promise<{ ok: true; value: number } | VerifyFailure> {
    const cached = statusCache.get(uri);
    if (cached && cached.until > Date.now()) return { ok: true, value: getStatus(cached.bytes, idx) };

    let token: string;
    try {
      const res = await safeFetch(uri, {
        allowedOrigin: iss,
        accept: "application/statuslist+jwt",
        maxBytes: 65_536,
      });
      if (res.status !== 200) return unable("STATUS_UNAVAILABLE");
      token = new TextDecoder().decode(res.body);
    } catch (e) {
      if (e instanceof SafeFetchError && e.code === "SAFE_FETCH_BLOCKED")
        return rejected("ISSUER_URL_NOT_REGISTERED");
      return unable("STATUS_UNAVAILABLE");
    }

    let outage: VerifyFailure | undefined;
    const list = await verifyStatusListToken(token, {
      uri,
      now: now(),
      resolveKey: async (kid) => {
        const { iat } = parseCompactJwt(token).payload;
        const key = await this.key(iss, kid, typeof iat === "number" ? iat : Infinity);
        if (key.ok) return key.publicJwk;
        if (key.outcome === "UNABLE_TO_VERIFY") outage = key;
        return null;
      },
    });
    if (outage) return outage;
    if (!list.ok) return list;

    if (env().STATUS_ANCHOR_REQUIRED) {
      try {
        const anchor = await registryReader().getStatusAnchor(issuerIdHash(iss), listIdHash(uri));
        if (anchor.digest.toLowerCase() !== `0x${await sha256Hex(list.bytes)}`)
          return unable("STATUS_ANCHOR_MISMATCH");
      } catch (e) {
        log.warn("chain_read_failed", errorFields(e));
        return unable("CHAIN_UNAVAILABLE");
      }
    }
    const seconds = Math.min(list.ttl ?? 0, env().STATUS_CACHE_SECONDS);
    if (seconds > 0) statusCache.set(uri, { bytes: list.bytes, until: Date.now() + seconds * 1000 });
    return { ok: true, value: getStatus(list.bytes, idx) };
  }

  /** `issuerKind` and `acceptTestEvidence` are always set, or core would skip step 11b (DV-12). */
  deps(): Omit<VerifyDeps, "resolveStatus"> {
    return {
      issuerKind: async (iss) => (await this.issuer(iss))?.kind,
      acceptTestEvidence: env().DEMO_MODE,
      resolveIssuerKey: (iss: string, kid: string, payload: CredentialPayload) =>
        this.key(iss, kid, payload.iat),
    };
  }
}

/** Step 18: the exact statement of §9.11. Returns the new attempt count. */
async function acquire(row: RequestRow): Promise<number> {
  const [got] = await db()
    .update(r)
    .set({
      state: "VERIFYING",
      verifyingUntil: sql`now() + interval '30 seconds'`,
      attempts: sql`${r.attempts} + 1`,
    })
    .where(and(eq(r.id, row.id), gt(r.expiresAt, sql`now()`), lt(r.attempts, MAX_ATTEMPTS), isOpen))
    .returning({ attempts: r.attempts });
  if (got) return got.attempts;

  const current = await loadRequest(row.id);
  const closed = closedError(current);
  if (closed) throw closed;
  if (
    current.state === "VERIFYING" &&
    current.verifyingUntil &&
    current.verifyingUntil.getTime() > Date.now()
  )
    throw new ApiError("REQUEST_BUSY");
  if (current.attempts >= MAX_ATTEMPTS) throw new ApiError("REQUEST_ATTEMPTS_EXHAUSTED");
  throw new ApiError("REQUEST_BUSY");
}

export async function verifyPresentation(
  requestId: string,
  presentation: string,
): Promise<PresentationResponse> {
  // §9.11 step 2
  const row = await loadRequest(requestId);
  const closed = closedError(row);
  if (closed) throw closed;
  const [verifier] = await db()
    .select({ name: verifiers.name })
    .from(verifiers)
    .where(eq(verifiers.id, row.verifierId));
  const respond = (
    code: VerificationCode,
    retryAllowed: boolean,
    disclosed: Record<string, unknown> = {},
    completed = false,
  ): PresentationResponse => ({
    outcome: outcomeForCode(code),
    code,
    retryAllowed,
    verifierName: verifier!.name,
    disclosedClaimNames: Object.keys(disclosed),
    returnTo: completed ? returnTo(row) : null,
  });

  const request: VerificationRequest = {
    audience: row.audience,
    nonce: row.nonce!,
    vcts: row.vcts,
    requiredClaims: row.requiredClaims,
    optionalClaims: row.optionalClaims,
  };
  const lookups = new Lookups();

  // Step 3: §5.6 steps 1 to 17. A failure never changes the state of the request.
  const checked = await verifyPresentationCore(presentation, request, lookups.deps(), now());
  if (!checked.ok) {
    const isOutage = checked.outcome === "UNABLE_TO_VERIFY";
    await db().update(r).set({ lastErrorCode: checked.code }).where(and(eq(r.id, row.id), isOpen));
    await addEvent(row, {
      kind: isOutage ? "UNABLE" : "REJECTED_ATTEMPT",
      outcome: checked.outcome,
      outcomeCode: checked.code,
    });
    log.info("presentation_refused", { requestId, outcome: checked.outcome, reason: checked.code });
    return respond(checked.code, isOutage && row.attempts < MAX_ATTEMPTS);
  }

  // Step 4
  const attempts = await acquire(row);
  await addEvent(row, { kind: "SUBMITTED" });

  // Step 5: §5.6 steps 19 to 22
  let result;
  try {
    result = await checkStatusAndClaims(checked, request, {
      resolveStatus: (uri, idx) => lookups.status(checked.iss, uri, idx),
    });
  } catch (e) {
    // The lock is released, and nothing was accepted.
    await release(row, null, attempts);
    throw e;
  }

  // Step 6: only the lock holder writes. A newer submission has raised `attempts`.
  if (!result.ok && result.outcome === "UNABLE_TO_VERIFY") {
    await release(row, result.code, attempts);
    await addEvent(row, { kind: "UNABLE", outcome: result.outcome, outcomeCode: result.code });
    log.info("presentation_unable", { requestId, outcome: result.outcome, reason: result.code });
    return respond(result.code, attempts < MAX_ATTEMPTS);
  }
  const { code } = result;
  const outcome = result.outcome as "VERIFIED" | "INCOMPLETE" | "REJECTED";
  const allowed = new Set([...row.requiredClaims, ...row.optionalClaims]);
  const disclosed =
    outcome === "REJECTED"
      ? {}
      : Object.fromEntries(Object.entries(checked.disclosedClaims).filter(([k]) => allowed.has(k)));
  const issuer = (await lookups.issuer(checked.iss))!;
  const stored = await db().transaction(async (tx) => {
    const done = await tx
      .update(r)
      .set({
        state: "COMPLETED",
        outcome,
        outcomeCode: code,
        nonce: null,
        walletAccountId: null,
        verifyingUntil: null,
        completedAt: sql`now()`,
        issuerName: issuer.name,
        checks: checksForFinal(code),
        disclosedClaims: disclosed,
        assurance: issuer.kind === "BRIDGE" ? "DOCUMENT_ATTESTED" : "ISSUED_BY_INSTITUTION",
        evidence: checked.evidence,
      })
      .where(and(eq(r.id, row.id), eq(r.state, "VERIFYING"), eq(r.attempts, attempts)))
      .returning({ id: r.id });
    if (done.length > 0) await addEvent(row, { kind: "COMPLETED", outcome, outcomeCode: code }, tx);
    return done.length > 0;
  });
  if (!stored) throw new ApiError("REQUEST_BUSY");
  log.info("presentation_completed", { requestId, outcome, reason: code });
  return respond(code, false, disclosed, true);
}

const release = (row: RequestRow, code: VerificationCode | null, attempts: number) =>
  db()
    .update(r)
    .set({ state: "PENDING", verifyingUntil: null, ...(code ? { lastErrorCode: code } : {}) })
    .where(
      and(
        eq(r.id, row.id),
        eq(r.state, "VERIFYING"),
        eq(r.attempts, attempts),
      ),
    );
