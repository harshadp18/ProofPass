import { CompactSign, type JWK } from 'jose';
import { EvidenceSchema, type ClaimValue, type Evidence } from '../api/common';
import { utf8Encode } from '../encoding';
import { assertP256PublicJwk, importEs256, publicJwkFrom } from '../keys';
import { CLAIM_NAMES, SD_JWT_VC_TYP, VALIDITY_DAYS, validateClaims, type VctId } from '../vct';
import { DECOY_COUNT, createDisclosure, decoyDigest } from './disclosure';
import { SdJwtError } from './errors';

export interface IssueInput {
  issuer: string;
  vct: VctId;
  claims: Record<string, ClaimValue>;
  holderPublicJwk: JWK;
  statusIdx: number;
  statusUri: string;
  issuerPrivateJwk: JWK;
  issuerKid: string;
  /** Seconds since epoch. */
  now: number;
  /** BRIDGE issuers only (§5.3): signed into the always-visible member `pp_evidence`. */
  evidence?: Evidence;
  /** Ends the credential earlier than its type does, e.g. with the licence it describes. Seconds. */
  notAfter?: number;
}

export const DAY = 86400;

/** `exp` of a credential issued at `now`: whole UTC days, so it tells nothing about the hour. */
export function expiryOf(vct: VctId, now: number, notAfter = Infinity): number {
  const day = Math.floor(now / DAY) * DAY;
  return Math.min(day + VALIDITY_DAYS[vct] * DAY, notAfter);
}

/** §5.4. Returns `issuerJwt~d1~…~dn~`. */
export async function issueSdJwtVc(input: IssueInput): Promise<string> {
  const parsed = validateClaims(input.vct, input.claims);
  if (!parsed.success) throw new SdJwtError('INVALID_CLAIMS', parsed.error.message);
  assertP256PublicJwk(input.holderPublicJwk);
  if (!Number.isInteger(input.statusIdx) || input.statusIdx < 0 || input.statusIdx > 16383) {
    throw new SdJwtError('INVALID_STATUS_IDX');
  }
  if (input.evidence !== undefined && !EvidenceSchema.safeParse(input.evidence).success) {
    throw new SdJwtError('INVALID_EVIDENCE');
  }

  const disclosures = [];
  for (const name of CLAIM_NAMES[input.vct]) {
    const value = input.claims[name];
    if (value === undefined) continue; // an absent optional claim gets no disclosure
    disclosures.push(await createDisclosure(name, value));
  }
  const digests = disclosures.map((d) => d.digest);
  for (let i = 0; i < DECOY_COUNT; i++) digests.push(await decoyDigest());
  digests.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const day = Math.floor(input.now / DAY) * DAY;
  const exp = expiryOf(input.vct, input.now, input.notAfter);
  if (exp <= input.now) throw new SdJwtError('INVALID_CLAIMS', 'already expired');
  const payload = {
    iss: input.issuer,
    iat: day,
    nbf: day,
    exp,
    vct: input.vct,
    cnf: { jwk: publicJwkFrom(input.holderPublicJwk) },
    status: { status_list: { idx: input.statusIdx, uri: input.statusUri } },
    _sd: digests,
    _sd_alg: 'sha-256',
    ...(input.evidence ? { pp_evidence: input.evidence } : {}),
  };
  const jwt = await new CompactSign(utf8Encode(JSON.stringify(payload)))
    .setProtectedHeader({ alg: 'ES256', typ: SD_JWT_VC_TYP, kid: input.issuerKid })
    .sign(await importEs256(input.issuerPrivateJwk));
  return `${jwt}~${disclosures.map((d) => `${d.encoded}~`).join('')}`;
}
