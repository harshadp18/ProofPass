import { CompactSign, compactVerify, type JWK } from 'jose';
import { utf8Encode } from '../encoding';
import { timingSafeEqualStr } from '../hash';
import { assertP256PublicJwk, importEs256, publicJwkFrom, thumbprint } from '../keys';
import { SdJwtError } from '../sdjwt/errors';
import { parseCompactJwt } from '../sdjwt/parse';

export const POP_TYP = 'openid4vci-proof+jwt';
export const INBOX_LINK_TYP = 'pp-inbox-link+jwt';
export const POP_IAT_WINDOW = 120;
export const INBOX_IAT_WINDOW = 60;
const MAX_PROOF_LENGTH = 4096;

async function signWithEmbeddedJwk(
  typ: string,
  payload: object,
  holderPrivateJwk: JWK,
): Promise<string> {
  return new CompactSign(utf8Encode(JSON.stringify(payload)))
    .setProtectedHeader({ alg: 'ES256', typ, jwk: publicJwkFrom(holderPrivateJwk) })
    .sign(await importEs256(holderPrivateJwk));
}

/** Verifies header (exactly alg, typ, jwk), key shape and signature; returns header jwk + payload. */
async function verifyEmbeddedJwk(
  jwt: string,
  typ: string,
): Promise<{ jwk: JWK; payload: Record<string, unknown> }> {
  if (jwt.length > MAX_PROOF_LENGTH) throw new SdJwtError('BAD_PROOF');
  let parsed;
  try {
    parsed = parseCompactJwt(jwt);
  } catch {
    throw new SdJwtError('BAD_PROOF');
  }
  const h = parsed.header;
  const keys = Object.keys(h).sort().join(',');
  if (keys !== 'alg,jwk,typ' || h.alg !== 'ES256' || h.typ !== typ)
    throw new SdJwtError('BAD_PROOF');
  try {
    assertP256PublicJwk(h.jwk);
    await compactVerify(jwt, await importEs256(h.jwk), { algorithms: ['ES256'] });
  } catch {
    throw new SdJwtError('BAD_PROOF');
  }
  return { jwk: publicJwkFrom(h.jwk as JWK), payload: parsed.payload };
}

/** Wallet side of §5.9. */
export const createPopJwt = (i: {
  holderPrivateJwk: JWK;
  audience: string;
  nonce: string;
  now: number;
}) =>
  signWithEmbeddedJwk(POP_TYP, { aud: i.audience, nonce: i.nonce, iat: i.now }, i.holderPrivateJwk);

/** Issuer side of §5.9. Throws SdJwtError('BAD_PROOF'); returns the jwk that becomes `cnf.jwk`. */
export async function verifyPopJwt(
  jwt: string,
  expected: { audience: string; nonce: string; now: number },
): Promise<JWK> {
  const { jwk, payload } = await verifyEmbeddedJwk(jwt, POP_TYP);
  if (payload.aud !== expected.audience) throw new SdJwtError('BAD_PROOF');
  if (typeof payload.nonce !== 'string' || !timingSafeEqualStr(payload.nonce, expected.nonce)) {
    throw new SdJwtError('BAD_PROOF');
  }
  if (typeof payload.iat !== 'number' || Math.abs(payload.iat - expected.now) > POP_IAT_WINDOW) {
    throw new SdJwtError('BAD_PROOF');
  }
  return jwk;
}

/** Wallet side of §8.1.8: `mbx = base64url(sha256(mailboxSecret))`. */
export const createInboxLinkProof = (i: {
  holderPrivateJwk: JWK;
  audience: string;
  mbx: string;
  now: number;
}) =>
  signWithEmbeddedJwk(
    INBOX_LINK_TYP,
    { aud: i.audience, iat: i.now, mbx: i.mbx },
    i.holderPrivateJwk,
  );

/** Issuer side of §8.1.8. Returns the holder thumbprint and `mbx`; throws BAD_PROOF. */
export async function verifyInboxLinkProof(
  jwt: string,
  expected: { audience: string; now: number },
): Promise<{ holderThumbprint: string; mbx: string }> {
  const { jwk, payload } = await verifyEmbeddedJwk(jwt, INBOX_LINK_TYP);
  if (payload.aud !== expected.audience) throw new SdJwtError('BAD_PROOF');
  if (typeof payload.iat !== 'number' || Math.abs(payload.iat - expected.now) > INBOX_IAT_WINDOW) {
    throw new SdJwtError('BAD_PROOF');
  }
  if (typeof payload.mbx !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(payload.mbx))
    throw new SdJwtError('BAD_PROOF');
  return { holderThumbprint: await thumbprint(jwk), mbx: payload.mbx };
}
