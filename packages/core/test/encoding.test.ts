import { describe, expect, it } from 'vitest';
import {
  b64uDecode,
  b64uEncode,
  bytesToHex,
  hexToBytes,
  randomB64u43,
  randomId22,
  timingSafeEqualStr,
  mailboxHash,
  secretHashHex,
} from '../src/index';

describe('TC-01 base64url', () => {
  it('round-trips empty, text and all byte values', () => {
    expect(b64uEncode(new Uint8Array())).toBe('');
    expect(b64uDecode('')).toEqual(new Uint8Array());
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(b64uDecode(b64uEncode(all))).toEqual(all);
    for (let n = 1; n < 40; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 0xff);
      expect(b64uDecode(b64uEncode(b))).toEqual(b);
    }
  });
  it('uses the URL alphabet without padding', () => {
    expect(b64uEncode(new Uint8Array([0xfb, 0xff]))).toBe('-_8');
    expect(b64uEncode(new Uint8Array([0]))).toBe('AA');
  });
  it('rejects padding, standard alphabet and impossible lengths', () => {
    expect(() => b64uDecode('AA==')).toThrow();
    expect(() => b64uDecode('+/8')).toThrow();
    expect(() => b64uDecode('A')).toThrow();
  });
  it('random identifiers have the §4.1 lengths', () => {
    expect(randomId22()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(randomB64u43()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomB64u43()).not.toBe(randomB64u43());
  });
  it('hex round-trip and constant-time compare', () => {
    expect(bytesToHex(hexToBytes('0x00ff10'))).toBe('00ff10');
    expect(timingSafeEqualStr('abc', 'abc')).toBe(true);
    expect(timingSafeEqualStr('abc', 'abd')).toBe(false);
    expect(timingSafeEqualStr('abc', 'abcd')).toBe(false);
  });
  it('P-7: mailbox hash is base64url, secret hashes are hex', async () => {
    expect(await mailboxHash('secret')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await secretHashHex('secret')).toBe(
      '2bb80d537b1da3e38bd30361aa855686bde0eacd7162fef6a25fe97bf527a25b',
    );
  });
});
