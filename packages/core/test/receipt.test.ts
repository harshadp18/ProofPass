import { describe, expect, it } from 'vitest';
import {
  extensionApi,
  generateP256,
  receiptJwks,
  secretHashHex,
  signReceipt,
  verifyReceipt,
  type JWK,
  type ReceiptInput,
} from '../src/index';
import { NOW, decodePart, signRaw, unsigned } from './helpers';

const ISS = 'https://platform.example';
const SITE = 'https://unsobered.com';
const ID = 'A'.repeat(22);

async function fixture() {
  const { privateJwk } = await generateP256();
  const jwks = await receiptJwks(privateJwk);
  const nonceHash = await secretHashHex('n'.repeat(43));
  const input: ReceiptInput = {
    iss: ISS,
    aud: SITE,
    jti: ID,
    channel: 'EXTENSION',
    policy: { id: 'age-over-21', version: 2, policyHash: 'a'.repeat(64) },
    outcome: 'VERIFIED',
    code: 'OK',
    disclosedClaims: { ageOver21: true },
    assurance: 'DOCUMENT_ATTESTED',
    evidence: 'TEST',
    nonceHash,
  };
  const expected = { jwks, iss: ISS, aud: SITE, requestId: ID, nonceHash, now: NOW };
  return { privateJwk, input, expected };
}

describe('TC-31 verification receipt (§5.15)', () => {
  it('signs and verifies', async () => {
    const f = await fixture();
    const jwt = await signReceipt(f.input, { privateJwk: f.privateJwk, now: NOW });
    expect(decodePart(jwt, 0)).toEqual({
      alg: 'ES256',
      typ: 'pp-receipt+jwt',
      kid: f.expected.jwks.keys[0]!.kid,
    });
    expect(await verifyReceipt(jwt, f.expected)).toEqual({
      ...f.input,
      iat: NOW,
      exp: NOW + 120,
    });
  });

  it('keeps ageOver21 false as a VERIFIED claim (P-4)', async () => {
    const f = await fixture();
    const jwt = await signReceipt(
      { ...f.input, disclosedClaims: { ageOver21: false } },
      { privateJwk: f.privateJwk, now: NOW },
    );
    expect((await verifyReceipt(jwt, f.expected)).disclosedClaims).toEqual({ ageOver21: false });
  });

  it('a receipt without a nonce matches only an expectation without one', async () => {
    const f = await fixture();
    const jwt = await signReceipt(
      { ...f.input, channel: 'REDIRECT', nonceHash: null },
      { privateJwk: f.privateJwk, now: NOW },
    );
    await expect(verifyReceipt(jwt, { ...f.expected, nonceHash: null })).resolves.toBeTruthy();
    await expect(verifyReceipt(jwt, f.expected)).rejects.toMatchObject({ code: 'BAD_RECEIPT' });
  });

  it('each wrong expectation → BAD_RECEIPT', async () => {
    const f = await fixture();
    const jwt = await signReceipt(f.input, { privateJwk: f.privateJwk, now: NOW });
    const other = await receiptJwks((await generateP256()).privateJwk);
    const sameKidOtherKey = { ...other.keys[0]!, kid: f.expected.jwks.keys[0]!.kid };
    const wrong: Partial<typeof f.expected>[] = [
      { jwks: other },
      { jwks: { keys: [sameKidOtherKey] } },
      { iss: 'https://evil.example' },
      { aud: 'https://sulavineyards.com' },
      { requestId: 'B'.repeat(22) },
      { nonceHash: 'b'.repeat(64) },
      { now: NOW - 61 },
      { now: NOW + 120 },
    ];
    for (const w of wrong)
      await expect(
        verifyReceipt(jwt, { ...f.expected, ...w }),
        Object.keys(w).join(),
      ).rejects.toMatchObject({ code: 'BAD_RECEIPT' });
    await expect(verifyReceipt(jwt, { ...f.expected, now: NOW - 60 })).resolves.toBeTruthy();
    await expect(verifyReceipt(jwt, { ...f.expected, now: NOW + 119 })).resolves.toBeTruthy();
  });

  it('forged headers and payloads → BAD_RECEIPT', async () => {
    const f = await fixture();
    const jwt = await signReceipt(f.input, { privateJwk: f.privateJwk, now: NOW });
    const h = decodePart(jwt, 0);
    const p = decodePart(jwt, 1);
    const sign = (header: object, payload: object, key: JWK = f.privateJwk) =>
      signRaw(header as Record<string, unknown>, payload as Record<string, unknown>, key);
    const [a, , c] = jwt.split('.');
    const forged = [
      'not-a-jwt',
      unsigned({ ...h, alg: 'none' }, p),
      unsigned({ ...h, alg: 'HS256' }, p),
      await sign({ ...h, typ: 'JWT' }, p),
      await sign({ ...h, kid: 'unknown' }, p),
      await sign({ alg: 'ES256', typ: h.typ }, p),
      `${a}.${Buffer.from(JSON.stringify({ ...p, outcome: 'REJECTED' })).toString('base64url')}.${c}`,
      // Signed by the platform key but not a valid receipt.
      await sign(h, { ...p, outcome: 'REJECTED', code: 'CREDENTIAL_REVOKED' }),
      await sign(h, { ...p, issuerName: 'Demo College' }),
      await sign(h, { ...p, exp: undefined }),
    ];
    for (const [i, x] of forged.entries())
      await expect(verifyReceipt(x, f.expected), `case ${i}`).rejects.toMatchObject({
        code: 'BAD_RECEIPT',
      });
  });

  it('disclosed claims are empty unless VERIFIED', async () => {
    const f = await fixture();
    for (const [outcome, code] of [
      ['REJECTED', 'CREDENTIAL_REVOKED'],
      ['INCOMPLETE', 'HOLDER_DECLINED'],
    ] as const) {
      const jwt = await signReceipt(
        { ...f.input, outcome, code },
        { privateJwk: f.privateJwk, now: NOW },
      );
      expect((await verifyReceipt(jwt, f.expected)).disclosedClaims).toEqual({});
    }
  });

  it('the published key set is public only', async () => {
    const { privateJwk } = await generateP256();
    const jwks = await receiptJwks(privateJwk);
    expect(extensionApi.ReceiptJwksResponse.safeParse(jwks).success).toBe(true);
    expect(JSON.stringify(jwks)).not.toContain(privateJwk.d);
    expect(
      extensionApi.ReceiptJwksResponse.safeParse({ keys: [{ ...jwks.keys[0], d: privateJwk.d }] })
        .success,
    ).toBe(false);
  });
});
