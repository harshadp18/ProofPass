import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CLAIM_NAMES,
  ISSUER_KINDS,
  SEED_POLICIES,
  VCT,
  VCTS_BY_KIND,
  VCT_IDS,
  createPresentation,
  issueSdJwtVc,
  isReservedClaimName,
  isVctAllowedForKind,
  latestPolicy,
  optionalClaims,
  policyHash,
  validateClaims,
  verifySdJwtPresentation,
  type ClaimValue,
  type Evidence,
  type IssuerKind,
  type VctId,
  type VerifyDeps,
} from '../src/index';
import {
  AUD,
  ISS,
  NONCE,
  NOW,
  SAMPLE_CLAIMS,
  STATUS_URI,
  decodePart,
  deps,
  request,
  setup,
  signRaw,
  type Setup,
} from './helpers';

const issueWith = (
  s: Setup,
  vct: VctId,
  evidence?: Evidence,
  claims: Record<string, ClaimValue> = SAMPLE_CLAIMS[vct],
) =>
  issueSdJwtVc({
    issuer: ISS,
    vct,
    claims,
    holderPublicJwk: s.holder.publicJwk,
    statusIdx: 7,
    statusUri: STATUS_URI,
    issuerPrivateJwk: s.issuer.privateJwk,
    issuerKid: s.kid,
    now: NOW,
    evidence,
  });

const verify = async (
  s: Setup,
  credential: string,
  claim: string,
  vct: VctId,
  extra: Partial<VerifyDeps> = {},
) =>
  verifySdJwtPresentation(
    {
      presentation: await createPresentation({
        credential,
        disclose: [claim],
        holderPrivateJwk: s.holder.privateJwk,
        audience: AUD,
        nonce: NONCE,
        now: NOW,
      }),
      request: request([claim], [], [vct]),
      now: NOW,
    },
    { ...deps(s), ...extra },
  );

const kind = (k: IssuerKind) => ({ issuerKind: () => k });

describe('TC-28 bridge claim schemas and kinds', () => {
  const aadhaar = SAMPLE_CLAIMS[VCT.AADHAAR_QR];
  const marksheet = SAMPLE_CLAIMS[VCT.MARKSHEET];

  it('aadhaar-qr: valid and invalid examples', () => {
    const ok = (o: object) => validateClaims(VCT.AADHAAR_QR, { ...aadhaar, ...o }).success;
    expect(ok({})).toBe(true);
    for (const gender of ['M', 'F', 'T']) expect(ok({ gender })).toBe(true);
    expect(ok({ gender: 'X' })).toBe(false);
    expect(ok({ name: '' })).toBe(false);
    expect(ok({ state: 'x'.repeat(121) })).toBe(false);
    expect(ok({ ageOver18: 'yes' })).toBe(false);
    // Document fields outside the allow-list can never become claims.
    for (const extra of ['dob', 'address', 'referenceId']) expect(ok({ [extra]: 'x' })).toBe(false);
  });

  it('marksheet: valid and invalid examples', () => {
    const ok = (o: object) => validateClaims(VCT.MARKSHEET, { ...marksheet, ...o }).success;
    expect(ok({})).toBe(true);
    for (const v of ['78%', '78.4%', '100%', '8.25 CGPA', '10 CGPA'])
      expect(ok({ percentageOrCgpa: v }), v).toBe(true);
    for (const v of ['78', '78.123%', 'CGPA', '8.25CGPA', ' 78%', 78])
      expect(ok({ percentageOrCgpa: v }), String(v)).toBe(false);
    expect(ok({ passingYear: 1949 })).toBe(false);
    expect(ok({ passingYear: 2019.5 })).toBe(false);
    expect(ok({ resultStatus: 'COMPARTMENT' })).toBe(false);
    expect(ok({ examTitle: 'x'.repeat(161) })).toBe(false);
  });

  it('only percentageOrCgpa may be absent, and what a signed document cannot prove', () => {
    for (const vct of VCT_IDS) {
      const withMarks: string[] = [VCT.MARKSHEET, VCT.DEGREE_CERTIFICATE];
      const expected = withMarks.includes(vct)
        ? ['percentageOrCgpa']
        : vct === VCT.SIGNED_DOCUMENT
          ? ['signedOn', 'documentType', 'holderName', 'issuingAuthority', 'documentDate']
          : [];
      expect(optionalClaims(vct), vct).toEqual(expected);
      for (const name of CLAIM_NAMES[vct]) {
        const { [name]: _omit, ...rest } = SAMPLE_CLAIMS[vct];
        expect(validateClaims(vct, rest).success, `${vct} without ${name}`).toBe(
          expected.includes(name),
        );
      }
    }
  });

  it('isVctAllowedForKind for all kinds and types', () => {
    for (const k of ISSUER_KINDS)
      for (const vct of VCT_IDS)
        expect(isVctAllowedForKind(k, vct), `${k} ${vct}`).toBe(
          (VCTS_BY_KIND[k] as readonly string[]).includes(vct),
        );
    expect(isVctAllowedForKind('BRIDGE', VCT.AADHAAR_QR)).toBe(true);
    expect(isVctAllowedForKind('COLLEGE', VCT.AADHAAR_QR)).toBe(false);
    expect(isVctAllowedForKind('BRIDGE', VCT.DEGREE)).toBe(false);
    expect(isVctAllowedForKind('BRIDGE', 'urn:unknown')).toBe(false);
  });

  it('aadhaar-qr has 5 disclosures; marksheet 8, or 7 without the optional claim', async () => {
    const s = await setup();
    const count = (c: string) => c.split('~').length - 2;
    const { percentageOrCgpa: _omit, ...without } = marksheet;
    const short = await issueWith(s, VCT.MARKSHEET, 'TEST', without);
    expect(count(await issueWith(s, VCT.AADHAAR_QR, 'TEST'))).toBe(5);
    expect(count(await issueWith(s, VCT.MARKSHEET, 'TEST'))).toBe(8);
    expect(count(short)).toBe(7);
    expect((decodePart(short, 1)._sd as string[]).length).toBe(7 + 2);
    expect(
      await verify(s, short, 'passedClass12', VCT.MARKSHEET, {
        ...kind('BRIDGE'),
        acceptTestEvidence: true,
      }),
    ).toMatchObject({ code: 'OK', disclosedClaims: { passedClass12: true } });
  });
});

describe('TC-29 policy versions', () => {
  // Recorded at ab35bf4, before v5.0.
  const V1_HASHES: Record<string, string> = {
    'student-discount': '6ad299766b75ee98f33ffa0efc4310c7fb59eae861e35362144a4661e5baac37',
    'internship-eligibility': '6133a9989bdd6bd816bc53ee1a0f57401127bbb597764c96c6c79240ed76aa12',
    'college-event': 'de924f63d7b34251c842698ff581a02d00f1774ad71249243a24a98ba118bb67',
    'exam-pass-check': '386630a3e336bddb21e7e9f882022992ebf320262defcf67526ba00046c04e72',
    'age-over-18': '398c3d62af2711018b617c61d4375c6e7ca4d3d2f039402992485d97206c8c60',
    'age-over-21': '9587f283f8be0681bc533be96908364906f973a354153c5425a1fc2adb3c6c4e',
    'degree-check': '721233da27b79e7a0d45c6ac5db15b20070af9e772d4babc39558bc42e67bd10',
    'employment-check': 'e40ce61b2568026d9a3ab33908526bee2fda666e98784a4d5cba2e6fd48b9bb1',
    'member-access': 'bcf08f4b812ee8146b8ee8ea5a25b68ecd8fc88351865b716fd184f0db1ca32e',
  };

  it('the nine v1 policies keep their v4.2 hashes', async () => {
    for (const [id, hash] of Object.entries(V1_HASHES)) {
      const p = SEED_POLICIES.find((x) => x.id === id && x.version === 1)!;
      expect(await policyHash(p), id).toBe(hash);
    }
  });

  it('v2 age policies accept aadhaar-qr and forbid every other claim of the four types', () => {
    for (const [id, claim] of [
      ['age-over-18', 'ageOver18'],
      ['age-over-21', 'ageOver21'],
    ] as const) {
      const latest = latestPolicy(SEED_POLICIES, id)!;
      expect(latest.version).toBe(3);
      expect(latest.requiredClaims).toEqual([claim]);
      const p = SEED_POLICIES.find((x) => x.id === id && x.version === 2)!;
      expect(latest.vcts).toEqual([...p.vcts, VCT.DRIVING_LICENCE]);
      expect(latest.forbiddenClaims).toEqual(
        expect.arrayContaining(['name', 'validUntil', 'licenceStatus']),
      );
      expect(p.vcts).toEqual([
        VCT.STUDENT_ENROLMENT,
        VCT.EMPLOYMENT,
        VCT.MEMBERSHIP,
        VCT.AADHAAR_QR,
      ]);
      expect(p.requiredClaims).toEqual([claim]);
      expect(p.optionalClaims).toEqual([]);
      const all = new Set(p.vcts.flatMap((v) => CLAIM_NAMES[v]));
      all.delete(claim);
      expect(new Set(p.forbiddenClaims)).toEqual(all);
      const v1 = SEED_POLICIES.find((x) => x.id === id && x.version === 1)!;
      expect(v1.vcts).not.toContain(VCT.AADHAAR_QR);
    }
  });

  it('latest-version lookup does not depend on row order', () => {
    expect(latestPolicy([...SEED_POLICIES].reverse(), 'age-over-21')?.version).toBe(3);
    expect(latestPolicy(SEED_POLICIES, 'class12-pass')?.version).toBe(1);
    expect(latestPolicy(SEED_POLICIES, 'graduation-check')?.version).toBe(1);
    expect(latestPolicy(SEED_POLICIES, 'degree-check')?.version).toBe(2);
    expect(latestPolicy(SEED_POLICIES, 'nope')).toBeUndefined();
  });
});

describe('TC-30 evidence', () => {
  it('round trip: visible and signed when given, absent otherwise', async () => {
    const s = await setup();
    for (const evidence of ['OFFICIAL', 'TEST'] as const) {
      const cred = await issueWith(s, VCT.AADHAAR_QR, evidence);
      expect(decodePart(cred, 1).pp_evidence).toBe(evidence);
      expect(
        await verify(s, cred, 'ageOver21', VCT.AADHAAR_QR, {
          ...kind('BRIDGE'),
          acceptTestEvidence: true,
        }),
      ).toMatchObject({ code: 'OK', evidence });
    }
    const enrolment = await issueWith(s, VCT.STUDENT_ENROLMENT);
    expect(decodePart(enrolment, 1)).not.toHaveProperty('pp_evidence');
    expect(await verify(s, enrolment, 'currentStudent', VCT.STUDENT_ENROLMENT)).toMatchObject({
      code: 'OK',
      evidence: null,
    });
    expect(isReservedClaimName('pp_evidence')).toBe(true);
    await expect(issueWith(s, VCT.AADHAAR_QR, 'FAKE' as Evidence)).rejects.toMatchObject({
      code: 'INVALID_EVIDENCE',
    });
  });

  it('changing TEST to OFFICIAL breaks the issuer signature; unknown values are malformed', async () => {
    const s = await setup();
    const cred = await issueWith(s, VCT.AADHAAR_QR, 'TEST');
    const [jwt, ...rest] = cred.split('~');
    const [h, , sig] = jwt!.split('.');
    const swap = (v: unknown) =>
      Buffer.from(JSON.stringify({ ...decodePart(jwt!, 1), pp_evidence: v })).toString('base64url');
    const forged = [`${h}.${swap('OFFICIAL')}.${sig}`, ...rest].join('~');
    expect(await verify(s, forged, 'ageOver21', VCT.AADHAAR_QR, kind('BRIDGE'))).toMatchObject({
      code: 'BAD_ISSUER_SIGNATURE',
    });
    for (const v of ['FAKE', null, true]) {
      const signed = await signRaw(
        decodePart(jwt!, 0),
        { ...decodePart(jwt!, 1), pp_evidence: v },
        s.issuer.privateJwk,
      );
      expect(
        await verify(s, [signed, ...rest].join('~'), 'ageOver21', VCT.AADHAAR_QR),
      ).toMatchObject({ code: 'BAD_CREDENTIAL_PAYLOAD' });
    }
  });

  it('step 5: BRIDGE must carry evidence, every other kind must not', async () => {
    const s = await setup();
    const accept = { acceptTestEvidence: true };
    expect(
      await verify(s, await issueWith(s, VCT.AADHAAR_QR), 'ageOver21', VCT.AADHAAR_QR, {
        ...kind('BRIDGE'),
        ...accept,
      }),
    ).toMatchObject({ outcome: 'REJECTED', code: 'BAD_CREDENTIAL_PAYLOAD' });
    const college = await issueWith(s, VCT.STUDENT_ENROLMENT, 'OFFICIAL');
    expect(
      await verify(s, college, 'currentStudent', VCT.STUDENT_ENROLMENT, {
        ...kind('COLLEGE'),
        ...accept,
      }),
    ).toMatchObject({ outcome: 'REJECTED', code: 'BAD_CREDENTIAL_PAYLOAD' });
  });

  it('step 11b: an issuer kind may only use its own types', async () => {
    const s = await setup();
    const degree = await issueWith(s, VCT.DEGREE);
    expect(await verify(s, degree, 'degreeAwarded', VCT.DEGREE, kind('COMMUNITY'))).toMatchObject({
      outcome: 'REJECTED',
      code: 'VCT_NOT_ALLOWED_FOR_ISSUER',
    });
    expect(await verify(s, degree, 'degreeAwarded', VCT.DEGREE, kind('COLLEGE'))).toMatchObject({
      code: 'OK',
    });
    // No pp_evidence, so step 5 passes and the type rule decides.
    expect(
      await verify(
        s,
        await issueWith(s, VCT.AADHAAR_QR),
        'ageOver21',
        VCT.AADHAAR_QR,
        kind('COLLEGE'),
      ),
    ).toMatchObject({ code: 'VCT_NOT_ALLOWED_FOR_ISSUER' });
  });

  it('step 11c: TEST evidence is rejected unless explicitly accepted', async () => {
    const s = await setup();
    const test = await issueWith(s, VCT.AADHAAR_QR, 'TEST');
    for (const extra of [kind('BRIDGE'), { ...kind('BRIDGE'), acceptTestEvidence: false }, {}])
      expect(await verify(s, test, 'ageOver21', VCT.AADHAAR_QR, extra)).toMatchObject({
        outcome: 'REJECTED',
        code: 'TEST_EVIDENCE_NOT_ACCEPTED',
      });
    const official = await issueWith(s, VCT.AADHAAR_QR, 'OFFICIAL');
    expect(await verify(s, official, 'ageOver21', VCT.AADHAAR_QR, kind('BRIDGE'))).toMatchObject({
      code: 'OK',
      evidence: 'OFFICIAL',
    });
  });

  it('an issuer without a kind is never accepted when the kind check is on', async () => {
    const s = await setup();
    const cred = await issueWith(s, VCT.DEGREE);
    expect(
      await verify(s, cred, 'degreeAwarded', VCT.DEGREE, { issuerKind: () => undefined }),
    ).toMatchObject({ code: 'ISSUER_NOT_REGISTERED' });
  });

  it('the 24 v4.2 vectors and 5 credentials are byte-identical (TC-06 checks their results)', () => {
    const file = JSON.parse(
      readFileSync(new URL('./vectors/vectors.json', import.meta.url), 'utf8'),
    ) as { credentials: Record<string, string>; vectors: unknown[] };
    const credentials = Object.fromEntries(Object.entries(file.credentials).slice(0, 5));
    const digest = createHash('sha256')
      .update(JSON.stringify([credentials, file.vectors.slice(0, 24)]))
      .digest('hex');
    expect(digest).toBe('8018db0b28fe87ee10cf487c41657db0823e5ac231f183e5b1e8f0e0eb8fe68a');
  });
});
