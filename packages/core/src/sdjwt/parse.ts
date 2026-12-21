import { b64uDecode, utf8Decode } from '../encoding';

export interface CompactJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signingInput: string;
  compact: string;
}

function decodeJsonPart(part: string): Record<string, unknown> {
  const v: unknown = JSON.parse(utf8Decode(b64uDecode(part)));
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    throw new Error('JWT part must be a JSON object');
  return v as Record<string, unknown>;
}

/** Parses a compact JWS without verifying it. */
export function parseCompactJwt(compact: string): CompactJwt {
  const parts = compact.split('.');
  if (parts.length !== 3 || parts.some((p, i) => p.length === 0 && i < 2))
    throw new Error('not a compact JWS');
  const [h, p] = parts as [string, string, string];
  return {
    header: decodeJsonPart(h),
    payload: decodeJsonPart(p),
    signingInput: `${h}.${p}`,
    compact,
  };
}

export interface SplitPresentation {
  issuerJwt: string;
  disclosures: string[];
  kbJwt: string;
  /** Everything before the KB-JWT, including the final `~`. */
  presentedSdJwt: string;
}

/** §5.6 step 2. Returns null when malformed. */
export function splitPresentation(presentation: string): SplitPresentation | null {
  const parts = presentation.split('~');
  // `jwt~kb` is a valid presentation with zero disclosures (�5.5 step 3), so 2 parts suffice (DEVIATIONS DV-06).
  if (parts.length < 2) return null;
  const issuerJwt = parts[0]!;
  const kbJwt = parts[parts.length - 1]!;
  const disclosures = parts.slice(1, -1);
  if (issuerJwt.length === 0 || kbJwt.length === 0) return null;
  if (disclosures.some((d) => d.length === 0)) return null;
  const presentedSdJwt = presentation.slice(0, presentation.length - kbJwt.length);
  return { issuerJwt, disclosures, kbJwt, presentedSdJwt };
}

/** Splits an issued credential (`jwt~d1~…~dn~`). */
export function splitCredential(credential: string): { issuerJwt: string; disclosures: string[] } {
  const parts = credential.split('~');
  if (parts.length < 2 || parts[parts.length - 1] !== '' || !parts[0])
    throw new Error('credential must end with ~');
  const disclosures = parts.slice(1, -1);
  if (disclosures.some((d) => d.length === 0)) throw new Error('empty disclosure');
  return { issuerJwt: parts[0], disclosures };
}
