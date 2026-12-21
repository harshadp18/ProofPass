import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  b64uEncode,
  emptyStatusList,
  generateP256,
  getStatus,
  setStatus,
  thumbprint,
  STATUS_LIST_BYTES,
} from '../src/index';
import {
  buildStatusListToken,
  decompressStatusList,
  verifyStatusListToken,
} from '../src/status/token';
import { decodePart, signRaw } from './helpers';

const URI = 'https://college.example/status/list-1';
const NOW = 1_766_400_000;

describe('TC-17 status bits', () => {
  it('idx 0 = 1 and idx 3 = 2 gives byte 0 = 0x81', () => {
    const b = emptyStatusList();
    setStatus(b, 0, 1);
    setStatus(b, 3, 2);
    expect(b[0]).toBe(0x81);
    expect(getStatus(b, 0)).toBe(1);
    expect(getStatus(b, 3)).toBe(2);
    expect(getStatus(b, 1)).toBe(0);
  });
  it('boundaries 0 and 16383; out of range throws', () => {
    const b = emptyStatusList();
    expect(b.length).toBe(STATUS_LIST_BYTES);
    setStatus(b, 16383, 3);
    expect(b[4095]).toBe(0xc0);
    setStatus(b, 16383, 0);
    expect(b[4095]).toBe(0);
    expect(() => getStatus(b, 16384)).toThrow();
    expect(() => setStatus(b, 0, 4)).toThrow();
    expect(() => getStatus(b, -1)).toThrow();
  });
});

describe('TC-23 S-PIN: draft-ietf-oauth-status-list-22 examples', () => {
  it('1-bit example (§4.1): lst eNrbuRgAAhcBXQ = 0xB9 0xA3', () => {
    const bytes = decompressStatusList('eNrbuRgAAhcBXQ');
    expect([...bytes]).toEqual([0xb9, 0xa3]);
    const expected = [1, 0, 0, 1, 1, 1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 1];
    expected.forEach((v, i) => expect(getStatus(bytes, i, 1)).toBe(v));
  });
  it('2-bit example (§4.1): lst eNo76fITAAPfAgc = 0xC9 0x44 0xF9', () => {
    const bytes = decompressStatusList('eNo76fITAAPfAgc');
    expect([...bytes]).toEqual([0xc9, 0x44, 0xf9]);
    const expected = [1, 2, 0, 3, 0, 1, 0, 1, 1, 2, 3, 3];
    expected.forEach((v, i) => expect(getStatus(bytes, i)).toBe(v));
    const rebuilt = new Uint8Array(3);
    expected.forEach((v, i) => setStatus(rebuilt, i, v));
    expect(b64uEncode(new Uint8Array(deflateSync(rebuilt, { level: 9 })))).toBe('eNo76fITAAPfAgc');
  });
});

async function fixture() {
  const issuer = await generateP256();
  const kid = await thumbprint(issuer.publicJwk);
  const resolveKey = async (k: string) => (k === kid ? issuer.publicJwk : null);
  return { issuer, kid, resolveKey };
}

describe('TC-18 status token round-trip', () => {
  it('build, verify, inflate, read', async () => {
    const f = await fixture();
    const bytes = emptyStatusList();
    setStatus(bytes, 4821, 1);
    setStatus(bytes, 9, 2);
    const { token, exp } = await buildStatusListToken({
      uri: URI,
      bytes,
      issuerPrivateJwk: f.issuer.privateJwk,
      kid: f.kid,
      now: NOW,
    });
    expect(exp).toBe(NOW + 86400);
    expect(decodePart(token, 0)).toEqual({ alg: 'ES256', typ: 'statuslist+jwt', kid: f.kid });
    expect(decodePart(token, 1)).toMatchObject({
      sub: URI,
      iat: NOW,
      exp: NOW + 86400,
      ttl: 300,
      status_list: { bits: 2 },
    });
    const r = await verifyStatusListToken(token, {
      uri: URI,
      now: NOW + 10,
      resolveKey: f.resolveKey,
    });
    if (!r.ok) throw new Error(r.code);
    expect(getStatus(r.bytes, 4821)).toBe(1);
    expect(getStatus(r.bytes, 9)).toBe(2);
    expect(getStatus(r.bytes, 0)).toBe(0);
    expect(r.ttl).toBe(300);
  });
});

describe('TC-24 status token failures', () => {
  it('bad signature, stale exp, wrong sub, wrong length, wrong typ', async () => {
    const f = await fixture();
    const other = await generateP256();
    const { token } = await buildStatusListToken({
      uri: URI,
      bytes: emptyStatusList(),
      issuerPrivateJwk: f.issuer.privateJwk,
      kid: f.kid,
      now: NOW,
    });
    const payload = decodePart(token, 1);
    const header = decodePart(token, 0);
    const check = (t: string, now = NOW) =>
      verifyStatusListToken(t, { uri: URI, now, resolveKey: f.resolveKey });

    expect(await check(await signRaw(header, payload, other.privateJwk))).toMatchObject({
      code: 'BAD_STATUS_LIST',
    });
    expect(await check(token, NOW + 86400 + 61)).toMatchObject({
      outcome: 'UNABLE_TO_VERIFY',
      code: 'STATUS_STALE',
    });
    expect(
      await verifyStatusListToken(token, {
        uri: `${URI}-other`,
        now: NOW,
        resolveKey: f.resolveKey,
      }),
    ).toMatchObject({ code: 'BAD_STATUS_LIST' });
    const short = b64uEncode(new Uint8Array(deflateSync(new Uint8Array(4095), { level: 9 })));
    expect(
      await check(
        await signRaw(
          header,
          { ...payload, status_list: { bits: 2, lst: short } },
          f.issuer.privateJwk,
        ),
      ),
    ).toMatchObject({ code: 'BAD_STATUS_LIST' });
    expect(
      await check(await signRaw({ ...header, typ: 'JWT' }, payload, f.issuer.privateJwk)),
    ).toMatchObject({ code: 'BAD_STATUS_LIST' });
    expect(
      await check(
        await signRaw(
          header,
          {
            ...payload,
            status_list: { bits: 1, lst: (payload.status_list as { lst: string }).lst },
          },
          f.issuer.privateJwk,
        ),
      ),
    ).toMatchObject({ code: 'BAD_STATUS_LIST' });
    expect(await check('not.a.jwt')).toMatchObject({ code: 'BAD_STATUS_LIST' });
  });
});
