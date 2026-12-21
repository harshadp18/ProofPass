import { describe, expect, it } from 'vitest';
import {
  createInboxLinkProof,
  createPopJwt,
  generateP256,
  mailboxHash,
  publicJwkFrom,
  randomB64u43,
  thumbprint,
  verifyInboxLinkProof,
  verifyPopJwt,
} from '../src/index';
import { decodePart, signRaw } from './helpers';

const AUD = 'https://college.example';
const NONCE = 'c'.repeat(43);
const NOW = 1_766_400_000;

describe('TC-21 issuance proof of possession', () => {
  it('valid proof returns the holder public JWK', async () => {
    const h = await generateP256();
    const jwt = await createPopJwt({
      holderPrivateJwk: h.privateJwk,
      audience: AUD,
      nonce: NONCE,
      now: NOW,
    });
    expect(decodePart(jwt, 0)).toEqual({
      alg: 'ES256',
      typ: 'openid4vci-proof+jwt',
      jwk: h.publicJwk,
    });
    expect(await verifyPopJwt(jwt, { audience: AUD, nonce: NONCE, now: NOW + 100 })).toEqual(
      h.publicJwk,
    );
  });
  it('rejects wrong aud, nonce, typ, alg, iat, embedded private key and foreign signature', async () => {
    const h = await generateP256();
    const other = await generateP256();
    const exp = { audience: AUD, nonce: NONCE, now: NOW };
    const ok = { aud: AUD, nonce: NONCE, iat: NOW };
    const hdr = { alg: 'ES256', typ: 'openid4vci-proof+jwt', jwk: h.publicJwk };
    const bad = [
      await signRaw(hdr, { ...ok, aud: 'https://evil.example' }, h.privateJwk),
      await signRaw(hdr, { ...ok, nonce: 'x'.repeat(43) }, h.privateJwk),
      await signRaw({ ...hdr, typ: 'JWT' }, ok, h.privateJwk),
      await signRaw(hdr, { ...ok, iat: NOW - 121 }, h.privateJwk),
      await signRaw({ ...hdr, jwk: h.privateJwk }, ok, h.privateJwk),
      await signRaw(hdr, ok, other.privateJwk),
      await signRaw({ ...hdr, kid: 'extra' }, ok, h.privateJwk),
      `${Buffer.from(JSON.stringify({ ...hdr, alg: 'none' })).toString('base64url')}.${Buffer.from(JSON.stringify(ok)).toString('base64url')}.`,
    ];
    for (const jwt of bad)
      await expect(verifyPopJwt(jwt, exp)).rejects.toMatchObject({ code: 'BAD_PROOF' });
  });
});

describe('inbox link proof (§8.1.8)', () => {
  it('round-trips mbx and holder thumbprint; rejects stale iat and wrong aud', async () => {
    const h = await generateP256();
    const mbx = await mailboxHash(randomB64u43());
    const jwt = await createInboxLinkProof({
      holderPrivateJwk: h.privateJwk,
      audience: AUD,
      mbx,
      now: NOW,
    });
    expect(decodePart(jwt, 0).typ).toBe('pp-inbox-link+jwt');
    expect(await verifyInboxLinkProof(jwt, { audience: AUD, now: NOW + 60 })).toEqual({
      holderThumbprint: await thumbprint(publicJwkFrom(h.privateJwk)),
      mbx,
    });
    await expect(verifyInboxLinkProof(jwt, { audience: AUD, now: NOW + 61 })).rejects.toMatchObject(
      { code: 'BAD_PROOF' },
    );
    await expect(
      verifyInboxLinkProof(jwt, { audience: 'https://other.example', now: NOW }),
    ).rejects.toMatchObject({ code: 'BAD_PROOF' });
  });
});
