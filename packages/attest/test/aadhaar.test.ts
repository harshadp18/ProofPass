import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  buildBody,
  buildText,
  signBody,
  tamper,
  toText,
  type Person,
} from '../scripts/aadhaar-payload';
import { loadAadhaarAnchors, verifyAadhaarQr, type TrustAnchor } from '../src/index';
import texts from './fixtures/aadhaar.json';

const CERTS = resolve(import.meta.dirname, '../certs');
const read = (path: string) => readFileSync(resolve(CERTS, path));
const demoAnchors = loadAadhaarAnchors(read, { trustTestKey: true });

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const anchors: TrustAnchor[] = [{ label: 'Unit test', evidence: 'TEST', key: publicKey }];
const PERSON: Person = {
  name: 'Zoë  Example ',
  dob: '15-08-2001',
  gender: 'F',
  state: ' Uttar  Pradesh',
};
const AT = new Date('2026-12-22T12:00:00Z');
const check = (person: Partial<Person>, at = AT) =>
  verifyAadhaarQr(buildText({ ...PERSON, ...person }, privateKey), anchors, at);

describe('TA-01 genuine codes', () => {
  it.each(['V1', 'V2', 'V3', 'V4', 'V5', 'V9', 'V10'] as const)(
    '%s verifies and returns only the claims',
    (marker) => {
      expect(verifyAadhaarQr(buildText(PERSON, privateKey, marker), anchors, AT)).toEqual({
        verdict: 'CRYPTO_VERIFIED',
        reason: 'OK',
        evidence: 'TEST',
        signerLabel: 'Unit test',
        claims: {
          ageOver18: true,
          ageOver21: true,
          name: 'Zoë Example',
          gender: 'F',
          state: 'Uttar Pradesh',
        },
      });
    },
  );
  it('accepts zlib as well as gzip', () => {
    const text = toText(signBody(buildBody(PERSON), privateKey), 'zlib');
    expect(verifyAadhaarQr(text, anchors, AT).reason).toBe('OK');
  });
  it('accepts the two demo holders with their age facts', () => {
    const one = verifyAadhaarQr(texts['aadhaar-holder-one'], demoAnchors, AT);
    const two = verifyAadhaarQr(texts['aadhaar-holder-two'], demoAnchors, AT);
    expect(one).toMatchObject({
      reason: 'OK',
      evidence: 'TEST',
      claims: { name: 'Demo Holder One', ageOver18: true, ageOver21: true },
    });
    expect(two).toMatchObject({ reason: 'OK', claims: { ageOver18: true, ageOver21: false } });
  });
});

describe('TA-02 changed content', () => {
  const tampered = { verdict: 'TAMPERED_SIGNATURE', reason: 'DIGEST_MISMATCH' };
  it('one byte of the birth year', () => {
    const text = toText(tamper(signBody(buildBody(PERSON), privateKey), '2001', '2000'));
    expect(verifyAadhaarQr(text, anchors, AT)).toMatchObject(tampered);
  });
  it('the tampered fixture', () => {
    const result = verifyAadhaarQr(texts['aadhaar-tampered'], demoAnchors, AT);
    expect(result).toMatchObject(tampered);
    expect(result).not.toHaveProperty('claims');
  });
});

describe('TA-03 unknown signer and damaged text', () => {
  const unknown = {
    verdict: 'UNTRUSTED_OR_UNSIGNED',
    reason: 'UNKNOWN_SIGNER',
    evidence: null,
    signerLabel: null,
  };
  it('a key that is not trusted', () => {
    expect(verifyAadhaarQr(texts['aadhaar-stranger'], demoAnchors, AT)).toEqual(unknown);
  });
  it('one changed bit of the signature', () => {
    const signed = signBody(buildBody(PERSON), privateKey);
    signed[signed.length - 100]! ^= 1;
    expect(verifyAadhaarQr(toText(signed), anchors, AT)).toEqual(unknown);
  });
  it('one changed digit of the text', () => {
    const text = buildText(PERSON, privateKey);
    const i = text.length >> 1;
    const changed = text.slice(0, i) + ((Number(text[i]) + 1) % 10) + text.slice(i + 1);
    expect(verifyAadhaarQr(changed, anchors, AT).reason).toBe('QR_CORRUPT');
  });
});

describe('TA-04 other codes', () => {
  it.each([
    ['too short', '1234567890'],
    ['a URL', `https://example.com/${'a'.repeat(600)}`],
    ['XML', `<?xml version="1.0"?>${'<a/>'.repeat(200)}`],
    ['digits with a line break', `${'1'.repeat(600)}\n`],
    ['digits that are not compressed data', '9'.repeat(600)],
  ])('%s', (_name, text) => {
    expect(verifyAadhaarQr(text, anchors, AT).reason).toBe('NOT_SECURE_QR');
  });
  it('data that expands beyond the limit', () => {
    // Bytes that do not compress keep the text above 500 digits; the zeros expand to 300 kB.
    const bomb = Buffer.concat([buildBody(PERSON), Buffer.alloc(300_000)]);
    const text = BigInt(`0x${gzipSync(bomb, { level: 9 }).toString('hex')}`).toString();
    expect(text).toMatch(/^[0-9]{500,7089}$/);
    expect(verifyAadhaarQr(text, anchors, AT).reason).toBe('QR_CORRUPT');
  });
});

describe('TA-07 age facts', () => {
  const ages = (dob: string, at?: string) => {
    const r = check({ dob }, at ? new Date(at) : AT);
    return r.reason === 'OK' && 'claims' in r ? [r.claims.ageOver18, r.claims.ageOver21] : r.reason;
  };
  it('the 18th birthday counts, the day before does not', () => {
    expect(ages('22-12-2008')).toEqual([true, false]);
    expect(ages('23-12-2008')).toEqual([false, false]);
    expect(ages('22/12/2005')).toEqual([true, true]);
  });
  it('uses the calendar day in India', () => {
    expect(ages('23-12-2008', '2026-12-22T18:29:00Z')).toEqual([false, false]);
    expect(ages('23-12-2008', '2026-12-22T18:31:00Z')).toEqual([true, false]);
  });
  it('29 February', () => {
    expect(ages('29-02-2008', '2026-02-27T12:00:00Z')).toEqual([false, false]);
    expect(ages('29-02-2008', '2026-03-01T12:00:00Z')).toEqual([true, false]);
    expect(ages('29-02-2007')).toBe('CLAIMS_INCOMPLETE');
  });
  it('a year alone means 31 December', () => {
    expect(ages('2008')).toEqual([false, false]);
    expect(ages('2008', '2026-12-31T12:00:00Z')).toEqual([true, false]);
  });
  it.each(['', '15-8-2001', '2001-08-15', '15-08/2001', '32-01-2001', '15.08.2001'])(
    'malformed date "%s"',
    (dob) => {
      const result = check({ dob });
      expect(result).toMatchObject({ verdict: 'CRYPTO_VERIFIED', reason: 'CLAIMS_INCOMPLETE' });
      expect(result).not.toHaveProperty('claims');
    },
  );
  it('a missing name, state or gender is not guessed', () => {
    for (const person of [{ name: ' ' }, { state: '' }, { gender: 'X' }, { name: 'a'.repeat(121) }])
      expect(check(person).reason).toBe('CLAIMS_INCOMPLETE');
  });
});

describe('TA-08 trust anchors', () => {
  it('a code of any official key is recognised, whatever its version', () => {
    // The private keys are UIDAI's, so every anchor is replaced by one of ours, one at a time.
    const official = loadAadhaarAnchors(read, { trustTestKey: false });
    expect(official).toHaveLength(7);
    for (let i = 0; i < official.length; i++) {
      // The signature of a code is 256 bytes: each key must have that size.
      expect(official[i]!.key.asymmetricKeyDetails).toMatchObject({ modulusLength: 2048 });
      const replaced = official.map((a, n) => (n === i ? { ...a, key: publicKey } : a));
      for (const marker of ['V1', 'V2', 'V5'] as const)
        expect(verifyAadhaarQr(buildText(PERSON, privateKey, marker), replaced, AT)).toMatchObject({
          reason: 'OK',
          evidence: 'OFFICIAL',
          signerLabel: 'UIDAI',
        });
    }
  });
  it('the test key is trusted only when it is switched on', () => {
    const official = loadAadhaarAnchors(read, { trustTestKey: false });
    expect(official.some((a) => a.evidence === 'TEST')).toBe(false);
    expect(verifyAadhaarQr(texts['aadhaar-holder-one'], official, AT).reason).toBe(
      'UNKNOWN_SIGNER',
    );
  });
});
