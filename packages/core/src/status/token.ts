/**
 * Status list token build/verify (§5.7.3, §5.7.4 steps 3–6 without fetch, cache and anchor).
 * Node only (zlib level 9): import from '@proofpass/core/status/token', not from the browser.
 */
import { deflateSync, inflateSync } from 'node:zlib';
import { CompactSign, compactVerify, type JWK } from 'jose';
import { b64uDecode, b64uEncode, utf8Encode } from '../encoding';
import { importEs256 } from '../keys';
import { rejected, unable, type VerifyFailure } from '../sdjwt/errors';
import { parseCompactJwt } from '../sdjwt/parse';
import {
  STATUS_BITS,
  STATUS_LIST_BYTES,
  STATUS_LIST_TYP,
  STATUS_TOKEN_LIFETIME,
  STATUS_TTL,
} from './constants';

export const SKEW = 60;

export const compressStatusList = (bytes: Uint8Array): Uint8Array =>
  new Uint8Array(deflateSync(bytes, { level: 9 }));
export const decompressStatusList = (lst: string): Uint8Array =>
  new Uint8Array(inflateSync(b64uDecode(lst)));

export interface BuildStatusTokenInput {
  uri: string;
  bytes: Uint8Array;
  issuerPrivateJwk: JWK;
  kid: string;
  /** Seconds since epoch. */
  now: number;
}

export async function buildStatusListToken(
  input: BuildStatusTokenInput,
): Promise<{ token: string; exp: number }> {
  if (input.bytes.length !== STATUS_LIST_BYTES) throw new Error('status list must be 4096 bytes');
  const exp = input.now + STATUS_TOKEN_LIFETIME;
  const payload = {
    sub: input.uri,
    iat: input.now,
    exp,
    ttl: STATUS_TTL,
    status_list: { bits: STATUS_BITS, lst: b64uEncode(compressStatusList(input.bytes)) },
  };
  const token = await new CompactSign(utf8Encode(JSON.stringify(payload)))
    .setProtectedHeader({ alg: 'ES256', typ: STATUS_LIST_TYP, kid: input.kid })
    .sign(await importEs256(input.issuerPrivateJwk));
  return { token, exp };
}

export interface VerifiedStatusList {
  ok: true;
  bytes: Uint8Array;
  ttl: number | undefined;
  iat: number;
  exp: number;
}

/**
 * Steps 3–6 of §5.7.4. `resolveKey(kid)` must apply §5.6 steps 7–8 for the same issuer and
 * return null when the key is not authorised.
 */
export async function verifyStatusListToken(
  token: string,
  opts: { uri: string; now: number; resolveKey: (kid: string) => Promise<JWK | null> },
): Promise<VerifiedStatusList | VerifyFailure> {
  let parsed;
  try {
    parsed = parseCompactJwt(token);
  } catch {
    return rejected('BAD_STATUS_LIST');
  }
  const { header, payload } = parsed;
  if (header.alg !== 'ES256' || header.typ !== STATUS_LIST_TYP || typeof header.kid !== 'string') {
    return rejected('BAD_STATUS_LIST');
  }
  const key = await opts.resolveKey(header.kid);
  if (!key) return rejected('BAD_STATUS_LIST');
  try {
    await compactVerify(token, await importEs256(key), { algorithms: ['ES256'] });
  } catch {
    return rejected('BAD_STATUS_LIST');
  }
  const sl = payload.status_list as { bits?: unknown; lst?: unknown } | undefined;
  if (payload.sub !== opts.uri || !sl || sl.bits !== STATUS_BITS || typeof sl.lst !== 'string') {
    return rejected('BAD_STATUS_LIST');
  }
  if (typeof payload.iat !== 'number' || typeof payload.exp !== 'number')
    return rejected('BAD_STATUS_LIST');
  if (payload.exp <= opts.now - SKEW) return unable('STATUS_STALE');
  let bytes: Uint8Array;
  try {
    bytes = decompressStatusList(sl.lst);
  } catch {
    return rejected('BAD_STATUS_LIST');
  }
  if (bytes.length !== STATUS_LIST_BYTES) return rejected('BAD_STATUS_LIST');
  const ttl = typeof payload.ttl === 'number' ? payload.ttl : undefined;
  return { ok: true, bytes, ttl, iat: payload.iat, exp: payload.exp };
}
