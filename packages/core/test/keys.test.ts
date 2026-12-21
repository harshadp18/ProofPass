import { describe, expect, it } from 'vitest';
import {
  assertP256PublicJwk,
  generateP256,
  kidToBytes32,
  publicJwkFrom,
  thumbprint,
  thumbprintBytes32,
} from '../src/index';

describe('TC-02 keys and thumbprints', () => {
  it('RFC 7638 example thumbprint', async () => {
    const rfcKey = {
      kty: 'RSA',
      n: '0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw',
      e: 'AQAB',
      alg: 'RS256',
      kid: '2011-04-29',
    };
    expect(await thumbprint(rfcKey)).toBe('NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs');
  });
  it('generateP256 exports minimal public JWK; thumbprint bytes32 matches kid', async () => {
    const { privateJwk, publicJwk } = await generateP256();
    expect(Object.keys(publicJwk).sort()).toEqual(['crv', 'kty', 'x', 'y']);
    expect(privateJwk.d).toBeTypeOf('string');
    expect(publicJwkFrom({ ...privateJwk, kid: 'x', use: 'sig' })).toEqual(publicJwk);
    const kid = await thumbprint(publicJwk);
    const b32 = await thumbprintBytes32(publicJwk);
    expect(b32).toMatch(/^0x[0-9a-f]{64}$/);
    expect(kidToBytes32(kid)).toBe(b32);
  });
  it('assertP256PublicJwk rejects private keys, other curves and wrong lengths', async () => {
    const { privateJwk, publicJwk } = await generateP256();
    expect(() => assertP256PublicJwk(publicJwk)).not.toThrow();
    expect(() => assertP256PublicJwk(privateJwk)).toThrow();
    expect(() => assertP256PublicJwk({ ...publicJwk, crv: 'P-384' })).toThrow();
    expect(() => assertP256PublicJwk({ ...publicJwk, x: 'AAAA' })).toThrow();
    expect(() => assertP256PublicJwk(null)).toThrow();
  });
});
