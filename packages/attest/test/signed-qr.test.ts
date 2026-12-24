/** TA-18: the signed QR code of a marksheet (F-30). */
import { createPublicKey, generateKeyPairSync } from 'node:crypto';
import { VCT } from '@proofpass/core';
import { describe, expect, it, vi } from 'vitest';
import { signQr } from '../scripts/marksheet-qr';
import { loadQrIssuers, verifySignedQr, type QrIssuer } from '../src/index';

const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const issuer = (kid: string, key: QrIssuer['key']): QrIssuer => ({
  kid,
  label: 'Unit board',
  board: 'Unit State Board',
  evidence: 'TEST',
  key,
});
const ISSUERS = [issuer('rsa', rsa.publicKey), issuer('ec', ec.publicKey)];
const FIELDS = {
  name: 'Example Holder',
  exam: 'Higher Secondary Certificate',
  level: 'CLASS_12',
  year: '2025',
  result: 'PASS',
  percentage: '81.50%',
};
const reasonOf = (text: string) => verifySignedQr(text, ISSUERS).reason;

describe('TA-18 signed QR code', () => {
  it.each([
    ['RS256', signQr(FIELDS, rsa.privateKey, 'rsa')],
    ['ES256', signQr(FIELDS, ec.privateKey, 'ec')],
  ])('%s gives the claims', (_alg, text) => {
    expect(verifySignedQr(text, ISSUERS)).toEqual({
      verdict: 'CRYPTO_VERIFIED',
      reason: 'OK',
      evidence: 'TEST',
      signerLabel: 'Unit board',
      vct: VCT.MARKSHEET,
      claims: {
        passedClass12: true,
        graduationVerified: false,
        studentName: 'Example Holder',
        institutionOrBoard: 'Unit State Board',
        examTitle: 'Higher Secondary Certificate',
        passingYear: 2025,
        resultStatus: 'PASS',
        percentageOrCgpa: '81.50%',
      },
    });
  });
  it('refuses another key, `alg: none`, a wrong algorithm and changed content', () => {
    const good = signQr(FIELDS, rsa.privateKey, 'rsa');
    const [head, , signature] = good.split('.');
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    const body = Buffer.from(JSON.stringify({ ...FIELDS, name: 'Other' })).toString('base64url');
    expect(reasonOf(signQr(FIELDS, other, 'rsa'))).toBe('DIGEST_MISMATCH');
    expect(reasonOf(`${head}.${body}.${signature}`)).toBe('DIGEST_MISMATCH');
    expect(reasonOf(signQr(FIELDS, rsa.privateKey, 'rsa', 'none'))).toBe('UNSUPPORTED_SIGNATURE');
    // The public key must not be usable as an HMAC secret.
    expect(reasonOf(signQr(FIELDS, rsa.privateKey, 'rsa', 'HS256'))).toBe('UNSUPPORTED_SIGNATURE');
    expect(reasonOf(signQr(FIELDS, rsa.privateKey, 'rsa', 'ES256'))).toBe('DIGEST_MISMATCH');
    expect(reasonOf(signQr(FIELDS, rsa.privateKey, 'nobody'))).toBe('UNKNOWN_SIGNER');
  });
  it('a link or plain text has no signature, and no address is opened', () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    for (const text of ['https://board.example/verify?id=1', '<xml/>', 'Name: X', '', 'a.b.c'])
      expect(verifySignedQr(text, ISSUERS)).toEqual({
        verdict: 'UNTRUSTED_OR_UNSIGNED',
        reason: 'NO_SIGNATURE',
        evidence: null,
        signerLabel: null,
      });
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });
  it('does not guess a missing value', () => {
    const { year: _year, ...rest } = FIELDS;
    expect(reasonOf(signQr(rest, rsa.privateKey, 'rsa'))).toBe('CLAIMS_INCOMPLETE');
    expect(reasonOf(signQr({ ...FIELDS, percentage: 81 }, rsa.privateKey, 'rsa'))).toBe(
      'CLAIMS_INCOMPLETE',
    );
    const other = verifySignedQr(signQr({ ...FIELDS, level: 'X' }, rsa.privateKey, 'rsa'), ISSUERS);
    expect(other).toMatchObject({ claims: { passedClass12: false } });
  });
  it('the demo key is trusted only when it is switched on', () => {
    const read = () => createPublicKey(rsa.privateKey).export({ type: 'spki', format: 'pem' });
    const load = (trustDemoCa: boolean) =>
      loadQrIssuers(() => Buffer.from(read() as string), { trustDemoCa });
    expect(load(false)).toEqual([]);
    expect(load(true)).toMatchObject([{ evidence: 'TEST' }]);
  });
});
