import { compactVerify, type JWK } from 'jose';
import { EvidenceSchema, type ClaimValue, type Evidence } from '../api/common';
import { sha256B64uAscii, timingSafeEqualStr } from '../hash';
import { importEs256, isP256PublicJwk } from '../keys';
import {
  CLAIM_NAMES,
  SD_JWT_VC_TYP,
  VCT_IDS,
  isReservedClaimName,
  isVctAllowedForKind,
  type IssuerKind,
  type VctId,
} from '../vct';
import { decodeDisclosure } from './disclosure';
import { rejected, type VerifyFailure } from './errors';
import { parseCompactJwt, splitPresentation } from './parse';
import { KB_JWT_TYP } from './present';

export const MAX_PRESENTATION_LENGTH = 32768;
export const SKEW = 60;
export const KB_IAT_WINDOW = 120;

export interface VerificationRequest {
  audience: string;
  nonce: string;
  vcts: readonly string[];
  requiredClaims: readonly string[];
  optionalClaims: readonly string[];
}

export interface CredentialPayload {
  iss: string;
  iat: number;
  nbf?: number;
  exp: number;
  vct: string;
  cnf: { jwk: JWK };
  status: { status_list: { idx: number; uri: string } };
  _sd: string[];
  _sd_alg: 'sha-256';
  pp_evidence?: Evidence;
}

/** Steps 5–8: issuer registered and active (DB + chain), metadata key, onchain key state. */
export type ResolveIssuerKey = (
  iss: string,
  kid: string,
  payload: CredentialPayload,
) => Promise<{ ok: true; publicJwk: JWK } | VerifyFailure>;

/** Steps 19 (fetch + verify list) and lookup of `idx`. Must return UNABLE for outages. */
export type ResolveStatus = (
  uri: string,
  idx: number,
) => Promise<{ ok: true; value: number } | VerifyFailure>;

export interface VerifyDeps {
  resolveIssuerKey: ResolveIssuerKey;
  resolveStatus: ResolveStatus;
  /**
   * Kind of the ACTIVE issuer registered for `iss`, or undefined when there is none. Enables the
   * evidence rule of step 5 and step 11b. The platform MUST pass it; without it both are skipped.
   */
  issuerKind?: (iss: string) => IssuerKind | undefined | Promise<IssuerKind | undefined>;
  /** Step 11c: true only when the platform runs with `DEMO_MODE=true`. Default: reject `TEST`. */
  acceptTestEvidence?: boolean;
}

type CoreDeps = Pick<VerifyDeps, 'resolveIssuerKey' | 'issuerKind' | 'acceptTestEvidence'>;

export interface CheckedPresentation {
  ok: true;
  iss: string;
  kid: string;
  vct: VctId;
  payload: CredentialPayload;
  /** `pp_evidence`, null for every issuer kind except BRIDGE. */
  evidence: Evidence | null;
  disclosedClaims: Record<string, ClaimValue>;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

function checkPayload(
  p: Record<string, unknown>,
): p is Record<string, unknown> & CredentialPayload {
  const cnf = p.cnf;
  const status = p.status;
  if (typeof p.iss !== 'string' || typeof p.vct !== 'string') return false;
  if (typeof p.iat !== 'number' || typeof p.exp !== 'number') return false;
  if (p.nbf !== undefined && typeof p.nbf !== 'number') return false;
  if (!isObj(cnf) || !isP256PublicJwk(cnf.jwk)) return false;
  if (!isObj(status) || !isObj(status.status_list)) return false;
  const sl = status.status_list;
  if (!isInt(sl.idx) || sl.idx < 0 || sl.idx > 16383 || typeof sl.uri !== 'string') return false;
  if (!Array.isArray(p._sd) || !p._sd.every((d) => typeof d === 'string')) return false;
  if ('pp_evidence' in p && !EvidenceSchema.safeParse(p.pp_evidence).success) return false;
  return p._sd_alg === 'sha-256';
}

/**
 * Steps 1–17 of §5.6. Makes no writes. On success the caller acquires the request (step 18)
 * and then calls {@link checkStatusAndClaims}.
 */
export async function verifyPresentationCore(
  presentation: string,
  request: VerificationRequest,
  deps: CoreDeps,
  now: number,
): Promise<CheckedPresentation | VerifyFailure> {
  // 1
  if (presentation.length > MAX_PRESENTATION_LENGTH) return rejected('PRESENTATION_TOO_LARGE');
  // 2
  const split = splitPresentation(presentation);
  if (!split) return rejected('MALFORMED_PRESENTATION');
  let jwt;
  try {
    jwt = parseCompactJwt(split.issuerJwt);
  } catch {
    return rejected('MALFORMED_PRESENTATION');
  }
  // 3
  const h = jwt.header;
  if (
    h.alg !== 'ES256' ||
    h.typ !== SD_JWT_VC_TYP ||
    typeof h.kid !== 'string' ||
    h.kid.length === 0 ||
    'jku' in h ||
    'x5u' in h ||
    'jwk' in h ||
    'crit' in h
  ) {
    return rejected('BAD_ISSUER_HEADER');
  }
  // 4
  const payload = jwt.payload;
  if (!checkPayload(payload)) return rejected('BAD_CREDENTIAL_PAYLOAD');
  const evidence = payload.pp_evidence ?? null;
  // 5 (evidence rule): exactly the BRIDGE kind carries `pp_evidence`. An unregistered issuer has no
  // kind and is rejected by resolveIssuerKey below.
  const kind = await deps.issuerKind?.(payload.iss);
  if (kind !== undefined && (kind === 'BRIDGE') !== (evidence !== null))
    return rejected('BAD_CREDENTIAL_PAYLOAD');
  // 5–8
  const key = await deps.resolveIssuerKey(payload.iss, h.kid, payload);
  if (!key.ok) return key;
  if (deps.issuerKind && kind === undefined) return rejected('ISSUER_NOT_REGISTERED');
  // 9
  try {
    await compactVerify(split.issuerJwt, await importEs256(key.publicJwk), {
      algorithms: ['ES256'],
    });
  } catch {
    return rejected('BAD_ISSUER_SIGNATURE');
  }
  // 10
  if (payload.nbf !== undefined && payload.nbf > now + SKEW)
    return rejected('CREDENTIAL_NOT_YET_VALID');
  if (payload.exp <= now - SKEW) return rejected('CREDENTIAL_EXPIRED');
  // 11a
  if (
    !request.vcts.includes(payload.vct) ||
    !(VCT_IDS as readonly string[]).includes(payload.vct)
  ) {
    return rejected('WRONG_CREDENTIAL_TYPE');
  }
  const vct = payload.vct as VctId;
  // 11b
  if (kind !== undefined && !isVctAllowedForKind(kind, vct))
    return rejected('VCT_NOT_ALLOWED_FOR_ISSUER');
  // 11c
  if (evidence === 'TEST' && deps.acceptTestEvidence !== true)
    return rejected('TEST_EVIDENCE_NOT_ACCEPTED');
  // 12
  const allowed = new Set(CLAIM_NAMES[vct]);
  const sd = new Set(payload._sd);
  const seenDigests = new Set<string>();
  const disclosedClaims: Record<string, ClaimValue> = {};
  for (const enc of split.disclosures) {
    let d;
    try {
      d = await decodeDisclosure(enc);
    } catch {
      return rejected('BAD_DISCLOSURE');
    }
    if (isReservedClaimName(d.name) || !allowed.has(d.name)) return rejected('BAD_DISCLOSURE');
    if (!sd.has(d.digest) || seenDigests.has(d.digest)) return rejected('BAD_DISCLOSURE');
    if (Object.prototype.hasOwnProperty.call(disclosedClaims, d.name))
      return rejected('BAD_DISCLOSURE');
    const v = d.value;
    if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean')
      return rejected('BAD_DISCLOSURE');
    seenDigests.add(d.digest);
    disclosedClaims[d.name] = v;
  }
  // 13
  let kb;
  try {
    kb = parseCompactJwt(split.kbJwt);
  } catch {
    return rejected('BAD_HOLDER_PROOF');
  }
  if (kb.header.alg !== 'ES256' || kb.header.typ !== KB_JWT_TYP)
    return rejected('BAD_HOLDER_PROOF');
  try {
    await compactVerify(split.kbJwt, await importEs256(payload.cnf.jwk), { algorithms: ['ES256'] });
  } catch {
    return rejected('BAD_HOLDER_PROOF');
  }
  const kp = kb.payload;
  // 14
  if (typeof kp.aud !== 'string' || kp.aud !== request.audience)
    return rejected('AUDIENCE_MISMATCH');
  // 15
  if (typeof kp.nonce !== 'string' || !timingSafeEqualStr(kp.nonce, request.nonce))
    return rejected('NONCE_MISMATCH');
  // 16
  if (typeof kp.iat !== 'number' || Math.abs(kp.iat - now) > KB_IAT_WINDOW)
    return rejected('HOLDER_PROOF_STALE');
  // 17
  if (kp.sd_hash !== (await sha256B64uAscii(split.presentedSdJwt)))
    return rejected('SD_HASH_MISMATCH');

  return { ok: true, iss: payload.iss, kid: h.kid, vct, payload, evidence, disclosedClaims };
}

export interface VerifiedPresentation {
  ok: true;
  outcome: 'VERIFIED';
  code: 'OK';
  iss: string;
  vct: VctId;
  evidence: Evidence | null;
  disclosedClaims: Record<string, ClaimValue>;
}

/**
 * Steps 19–22. `ageOver18: false` is VERIFIED with `{ ageOver18: false }` (P-4); the verifier
 * enforces the boolean.
 */
export async function checkStatusAndClaims(
  checked: CheckedPresentation,
  request: VerificationRequest,
  deps: Pick<VerifyDeps, 'resolveStatus'>,
): Promise<VerifiedPresentation | VerifyFailure> {
  const { uri, idx } = checked.payload.status.status_list;
  // 19
  let uriOrigin: string;
  try {
    uriOrigin = new URL(uri).origin;
  } catch {
    return rejected('STATUS_URI_NOT_ALLOWED');
  }
  if (uriOrigin !== checked.iss) return rejected('STATUS_URI_NOT_ALLOWED');
  const status = await deps.resolveStatus(uri, idx);
  if (!status.ok) return status;
  // 20
  if (status.value === 1) return rejected('CREDENTIAL_REVOKED');
  if (status.value === 2) return rejected('CREDENTIAL_SUSPENDED');
  if (status.value !== 0) return rejected('BAD_STATUS_LIST');
  // 21
  const requested = new Set([...request.requiredClaims, ...request.optionalClaims]);
  if (Object.keys(checked.disclosedClaims).some((n) => !requested.has(n)))
    return rejected('UNREQUESTED_DISCLOSURE');
  // 22
  if (request.requiredClaims.some((n) => !(n in checked.disclosedClaims))) {
    return { ok: false, outcome: 'INCOMPLETE', code: 'REQUIRED_CLAIM_MISSING' };
  }
  return {
    ok: true,
    outcome: 'VERIFIED',
    code: 'OK',
    iss: checked.iss,
    vct: checked.vct,
    evidence: checked.evidence,
    disclosedClaims: checked.disclosedClaims,
  };
}

/**
 * Full §5.6 without request state. `acquire` (step 18) runs between 17 and 19; return false
 * when the request could not be acquired (the caller then answers per §9.11 step 4).
 */
export async function verifySdJwtPresentation(
  input: {
    presentation: string;
    request: VerificationRequest;
    now: number;
    acquire?: () => Promise<boolean>;
  },
  deps: VerifyDeps,
): Promise<VerifiedPresentation | VerifyFailure | { ok: false; notAcquired: true }> {
  const checked = await verifyPresentationCore(input.presentation, input.request, deps, input.now);
  if (!checked.ok) return checked;
  if (input.acquire && !(await input.acquire())) return { ok: false, notAcquired: true };
  return checkStatusAndClaims(checked, input.request, deps);
}
