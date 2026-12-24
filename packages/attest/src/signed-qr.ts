/**
 * Signed QR code of a marksheet → verdict and, only for `OK`, the claims (F-30, SPEC §9.27.1). Accepts
 * only a compact JWS from a pinned key. A link in a code is never opened: it proves nothing.
 */
import { verify, type KeyObject } from 'node:crypto';
import { VCT } from '@proofpass/core';
import type { DocumentResult } from './documents/index';
import { toMarksheetClaims } from './marksheet/claims';
import type { ExamLevel } from './marksheet/profiles/profile';
import type { QrIssuer } from './trust/qr-issuers';
import { VERDICT_BY_REASON, type AttestReason } from './verdict';

const JWS = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/;
const LEVELS: readonly string[] = ['CLASS_10', 'CLASS_12', 'DEGREE'] satisfies ExamLevel[];

function decode(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** The algorithm must fit the pinned key; the code cannot choose another one. */
function matches(alg: unknown, key: KeyObject, data: Buffer, signature: Buffer): boolean {
  if (alg === 'RS256' && key.asymmetricKeyType === 'rsa')
    return verify('sha256', data, key, signature);
  if (alg === 'ES256' && key.asymmetricKeyDetails?.namedCurve === 'prime256v1')
    return verify('sha256', data, { key, dsaEncoding: 'ieee-p1363' }, signature);
  return false;
}

export function verifySignedQr(text: string, issuers: readonly QrIssuer[]): DocumentResult {
  const rejected = (reason: Exclude<AttestReason, 'OK'>, issuer?: QrIssuer): DocumentResult => ({
    verdict: VERDICT_BY_REASON[reason],
    reason,
    evidence: issuer?.evidence ?? null,
    signerLabel: issuer?.label ?? null,
  });
  const parts = JWS.exec(text.trim());
  const header = parts && decode(parts[1]!);
  if (!parts || !header) return rejected('NO_SIGNATURE');
  if (header.alg !== 'RS256' && header.alg !== 'ES256') return rejected('UNSUPPORTED_SIGNATURE');
  const issuer = issuers.find((i) => i.kid === header.kid);
  if (!issuer) return rejected('UNKNOWN_SIGNER');
  const signed = Buffer.from(`${parts[1]}.${parts[2]}`, 'latin1');
  if (!matches(header.alg, issuer.key, signed, Buffer.from(parts[3]!, 'base64url')))
    return rejected('DIGEST_MISMATCH', issuer);

  const fields = decode(parts[2]!);
  const field = (name: string) => {
    const value = fields?.[name];
    return typeof value === 'string' && value ? value : null;
  };
  const level = field('level');
  const claims = toMarksheetClaims({
    studentName: field('name'),
    institutionOrBoard: issuer.board,
    examTitle: field('exam'),
    examLevel: LEVELS.includes(level ?? '') ? (level as ExamLevel) : 'OTHER',
    passingYear: field('year'),
    result: field('result'),
    percentageOrCgpa: fields && 'percentage' in fields ? field('percentage') : undefined,
  });
  if (!claims) return rejected('CLAIMS_INCOMPLETE', issuer);
  return {
    verdict: 'CRYPTO_VERIFIED',
    reason: 'OK',
    evidence: issuer.evidence,
    signerLabel: issuer.label,
    vct: VCT.MARKSHEET,
    claims,
  };
}
