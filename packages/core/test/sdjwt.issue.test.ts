import { describe, expect, it } from 'vitest';
import {
  CLAIM_NAMES,
  SD_JWT_VC_TYP,
  VCT,
  VCT_IDS,
  VALIDITY_DAYS,
  decodeDisclosure,
  issueSdJwtVc,
} from '../src/index';
import { ISS, NOW, SAMPLE_CLAIMS, STATUS_URI, decodePart, issue, setup } from './helpers';

const EXPECTED_DISCLOSURES = {
  [VCT.STUDENT_ENROLMENT]: 6,
  [VCT.SEMESTER_RESULT]: 5,
  [VCT.DEGREE]: 4,
  [VCT.EMPLOYMENT]: 7,
  [VCT.MEMBERSHIP]: 6,
  [VCT.AADHAAR_QR]: 5,
  [VCT.MARKSHEET]: 8,
  [VCT.DEGREE_CERTIFICATE]: 7,
  [VCT.DRIVING_LICENCE]: 6,
  [VCT.DIGILOCKER_DOCUMENT]: 3,
  [VCT.SIGNED_DOCUMENT]: 6,
} as const;

describe('TC-03 / TC-04 issuance', () => {
  for (const vct of VCT_IDS) {
    it(`${vct}: ends with ~, ${EXPECTED_DISCLOSURES[vct]} disclosures, _sd = n + 2 sorted, digests present`, async () => {
      const s = await setup();
      const cred = await issue(s, vct);
      expect(cred.endsWith('~')).toBe(true);
      const parts = cred.split('~');
      const discs = parts.slice(1, -1);
      expect(discs).toHaveLength(EXPECTED_DISCLOSURES[vct]);
      const payload = decodePart(parts[0]!, 1) as { _sd: string[]; [k: string]: unknown };
      expect(payload._sd).toHaveLength(discs.length + 2);
      expect([...payload._sd].sort()).toEqual(payload._sd);
      const decoded = await Promise.all(discs.map(decodeDisclosure));
      expect(decoded.map((d) => d.name)).toEqual(CLAIM_NAMES[vct]);
      for (const d of decoded) expect(payload._sd).toContain(d.digest);
      expect(Object.fromEntries(decoded.map((d) => [d.name, d.value]))).toEqual(SAMPLE_CLAIMS[vct]);
    });
  }

  it('`notAfter` can only shorten a credential, and never to the past', async () => {
    const s = await setup();
    const expOf = async (notAfter?: number) => {
      const cred = await issueSdJwtVc({
        issuer: ISS,
        vct: VCT.DRIVING_LICENCE,
        claims: SAMPLE_CLAIMS[VCT.DRIVING_LICENCE],
        holderPublicJwk: s.holder.publicJwk,
        statusIdx: 7,
        statusUri: STATUS_URI,
        issuerPrivateJwk: s.issuer.privateJwk,
        issuerKid: s.kid,
        now: NOW,
        notAfter,
      });
      return (decodePart(cred.split('~')[0]!, 1) as { exp: number }).exp;
    };
    const normal = await expOf();
    expect(await expOf(normal + 1)).toBe(normal);
    expect(await expOf(NOW + 10)).toBe(NOW + 10);
    await expect(expOf(NOW)).rejects.toMatchObject({ code: 'INVALID_CLAIMS' });
  });

  it('header and visible payload follow §5.3', async () => {
    const s = await setup();
    const cred = await issue(s);
    const jwt = cred.split('~')[0]!;
    expect(decodePart(jwt, 0)).toEqual({ alg: 'ES256', typ: SD_JWT_VC_TYP, kid: s.kid });
    const p = decodePart(jwt, 1);
    const day = Math.floor(NOW / 86400) * 86400;
    expect(p).toMatchObject({
      iss: ISS,
      iat: day,
      nbf: day,
      exp: day + VALIDITY_DAYS[VCT.STUDENT_ENROLMENT] * 86400,
      vct: VCT.STUDENT_ENROLMENT,
      _sd_alg: 'sha-256',
    });
    expect(p.cnf).toEqual({ jwk: s.holder.publicJwk });
    expect(p.status).toEqual({ status_list: { idx: 7, uri: STATUS_URI } });
    for (const name of CLAIM_NAMES[VCT.STUDENT_ENROLMENT]) expect(p).not.toHaveProperty(name);
  });

  it('rejects invalid claims, a private holder key and a bad status index', async () => {
    const s = await setup();
    const base = {
      issuer: ISS,
      vct: VCT.DEGREE,
      holderPublicJwk: s.holder.publicJwk,
      statusIdx: 1,
      statusUri: STATUS_URI,
      issuerPrivateJwk: s.issuer.privateJwk,
      issuerKid: s.kid,
      now: NOW,
    };
    await expect(
      issueSdJwtVc({ ...base, claims: { ...SAMPLE_CLAIMS[VCT.DEGREE], extra: 1 } }),
    ).rejects.toThrow();
    await expect(
      issueSdJwtVc({
        ...base,
        claims: SAMPLE_CLAIMS[VCT.DEGREE],
        holderPublicJwk: s.holder.privateJwk,
      }),
    ).rejects.toThrow();
    await expect(
      issueSdJwtVc({ ...base, claims: SAMPLE_CLAIMS[VCT.DEGREE], statusIdx: 16384 }),
    ).rejects.toThrow();
  });
});
