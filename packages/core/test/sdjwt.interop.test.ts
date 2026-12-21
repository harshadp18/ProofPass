/**
 * TC-22 (own-implementation path, §5.13): our credentials and presentations against the
 * @sd-jwt/sd-jwt-vc library (dev dependency only).
 */
import { SdJwtVcInstance } from '@sd-jwt/sd-jwt-vc';
import { describe, expect, it } from 'vitest';
import { b64uDecode, createPresentation, sha256, utf8Encode, type JWK } from '../src/index';
import { AUD, NONCE, SAMPLE_CLAIMS, issue, setup } from './helpers';

async function es256Verify(jwk: JWK, data: string, sig: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk as JsonWebKey,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    b64uDecode(sig) as BufferSource,
    utf8Encode(data) as BufferSource,
  );
}

const hasher = async (data: string | ArrayBuffer) =>
  sha256(typeof data === 'string' ? utf8Encode(data) : new Uint8Array(data));

describe('TC-22 interoperability with @sd-jwt/sd-jwt-vc', () => {
  it('library decodes our credential to the input claims', async () => {
    const s = await setup();
    const cred = await issue(s);
    const lib = new SdJwtVcInstance({ hasher, hashAlg: 'sha-256' });
    const claims = (await lib.getClaims(cred)) as Record<string, unknown>;
    expect(claims).toMatchObject(SAMPLE_CLAIMS['urn:proofpass:vct:student-enrolment:v1']);
  });

  it('library verifies our presentation with key binding required', async () => {
    const s = await setup();
    const now = Math.floor(Date.now() / 1000);
    const cred = await issue(s, undefined, now);
    const pres = await createPresentation({
      credential: cred,
      disclose: ['currentStudent'],
      holderPrivateJwk: s.holder.privateJwk,
      audience: AUD,
      nonce: NONCE,
      now,
    });
    const lib = new SdJwtVcInstance({
      hasher,
      hashAlg: 'sha-256',
      verifier: (data: string, sig: string) => es256Verify(s.issuer.publicJwk, data, sig),
      kbVerifier: (data: string, sig: string, payload: unknown) =>
        es256Verify((payload as { cnf: { jwk: JWK } }).cnf.jwk, data, sig),
      loadTypeMetadataFormat: false,
    });
    const r = await lib.verify(pres, {
      keyBindingNonce: NONCE,
      expectedKeyBindingAudience: AUD,
      disableStatusVerification: true,
      currentDate: now,
    });
    expect((r.payload as Record<string, unknown>).currentStudent).toBe(true);
    expect((r.payload as Record<string, unknown>).programme).toBeUndefined();
    expect(r.kb).toBeTruthy();
  });
});
