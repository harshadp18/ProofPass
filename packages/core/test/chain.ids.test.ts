import { keccak256, toHex } from 'viem';
import { describe, expect, it } from 'vitest';
import {
  generateP256,
  issuerIdHash,
  listIdHash,
  thumbprint,
  thumbprintBytes32,
  kidToBytes32,
} from '../src/index';

describe('onchain identifiers (§5.10)', () => {
  it('issuerIdHash and listIdHash are keccak256 of the exact UTF-8 string', () => {
    expect(issuerIdHash('https://college.example')).toBe(
      keccak256(toHex('https://college.example')),
    );
    expect(issuerIdHash('https://college.example/')).not.toBe(
      issuerIdHash('https://college.example'),
    );
    expect(listIdHash('https://college.example/status/1')).toMatch(/^0x[0-9a-f]{64}$/);
  });
  it('thumbprintBytes32 equals kidToBytes32(kid)', async () => {
    const { publicJwk } = await generateP256();
    expect(await thumbprintBytes32(publicJwk)).toBe(kidToBytes32(await thumbprint(publicJwk)));
  });
});
