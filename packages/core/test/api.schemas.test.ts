import { describe, expect, it } from 'vitest';
import {
  issuerApi as I,
  platformApi as P,
  ERROR_CODES,
  ERROR_HTTP_STATUS,
  ErrorEnvelopeSchema,
} from '../src/index';

const id22 = 'AAAAAAAAAAAAAAAAAAAAAA';
const b43 = 'A'.repeat(43);
const iso = '2026-12-21T10:00:00.000Z';
const uuid = '123e4567-e89b-42d3-a456-426614174000';
const tx = '0x' + 'a'.repeat(64);
const vct = 'urn:proofpass:vct:student-enrolment:v1';

const cases: [
  string,
  { parse: (v: unknown) => unknown; safeParse: (v: unknown) => { success: boolean } },
  unknown,
  unknown,
][] = [
  [
    'issuer login',
    I.LoginRequest,
    { email: 'a@b.co', password: 'x'.repeat(12) },
    { email: 'a@b.co', password: 'short' },
  ],
  [
    'issuer create offer',
    I.CreateOfferRequest,
    { memberId: uuid, vct, channel: 'DIGITAL' },
    { memberId: uuid, vct, channel: 'SMS' },
  ],
  [
    'semester required for result',
    I.CreateOfferRequest,
    { memberId: uuid, vct: 'urn:proofpass:vct:semester-result:v1', semester: 3, channel: 'PAPER' },
    { memberId: uuid, vct: 'urn:proofpass:vct:semester-result:v1', channel: 'PAPER' },
  ],
  [
    'status',
    I.CredentialStatusRequest,
    { action: 'REVOKE', reason: 'LEFT_ORGANISATION' },
    { action: 'REVOKE' },
  ],
  [
    'status response',
    I.CredentialStatusResponse,
    { state: 'REVOKED', statusListVersion: 2, anchorTx: null },
    { state: 'GONE', statusListVersion: 2, anchorTx: null },
  ],
  [
    'rotate response',
    I.RotateKeyResponse,
    { newKid: 'k', addTx: tx, retireTx: null, retirePending: true },
    { newKid: 'k', addTx: tx },
  ],
  ['redeem', I.RedeemRequest, { proof: 'a.b.c' }, { proof: '' }],
  [
    'offer nonce',
    I.OfferNonceResponse,
    { cNonce: b43, expiresAt: iso },
    { cNonce: 'short', expiresAt: iso },
  ],
  [
    'doc status',
    I.DocStatusResponse,
    {
      docId: id22,
      issuer: { name: 'X', origin: 'https://x.example' },
      vctDisplayName: 'Degree',
      issuedOn: '2026-12-21',
      state: 'UNCLAIMED',
    },
    {
      docId: 'bad',
      issuer: { name: 'X', origin: 'o' },
      vctDisplayName: 'D',
      issuedOn: '2026-12-21',
      state: 'UNCLAIMED',
    },
  ],
  ['inbox link', I.InboxLinkRequest, { proof: 'a.b.c' }, {}],
  ['demo reset', I.DemoResetRequest, { confirm: 'RESET DEMO' }, { confirm: 'yes' }],
  ['mark compromised', I.MarkCompromisedRequest, { confirm: 'COMPROMISED' }, { confirm: 'ok' }],
  [
    'platform login',
    P.LoginRequest,
    { email: 'a@b.co', password: 'x'.repeat(12) },
    { email: 'nope', password: 'x'.repeat(12) },
  ],
  [
    'register issuer',
    P.RegisterIssuerRequest,
    {
      name: 'Demo College',
      origin: 'https://c.example',
      kind: 'COLLEGE',
      controllerAddress: '0x' + '1'.repeat(40),
      initialKid: 'k',
    },
    {
      name: 'Demo College',
      origin: 'https://c.example',
      kind: 'SCHOOL',
      controllerAddress: '0x1',
      initialKid: 'k',
    },
  ],
  [
    'create request',
    P.CreateRequestBody,
    { policyId: 'age-over-18', optionalClaims: [] },
    { policyId: '', optionalClaims: [] },
  ],
  ['presentation', P.PresentationRequest, { presentation: 'a~b~c' }, { presentation: '' }],
  [
    'presentation response',
    P.PresentationResponse,
    {
      outcome: 'VERIFIED',
      code: 'OK',
      retryAllowed: false,
      verifierName: 'V',
      disclosedClaimNames: ['ageOver18'],
    },
    {
      outcome: 'MAYBE',
      code: 'OK',
      retryAllowed: false,
      verifierName: 'V',
      disclosedClaimNames: [],
    },
  ],
  ['api key create', P.CreateApiKeyRequest, { label: 'site' }, { label: '' }],
  [
    'api key response',
    P.CreateApiKeyResponse,
    { id: uuid, label: 's', prefix: 'pp_sk_ab12', key: 'pp_sk_' + b43 },
    { id: uuid, label: 's', prefix: 'pp_sk_ab12', key: 'pp_sk_short' },
  ],
  [
    'signup',
    P.VerifierSignupRequest,
    { orgName: 'Acme', domain: 'acme.example', email: 'a@b.co', password: 'x'.repeat(12) },
    { orgName: 'A', domain: 'acme.example', email: 'a@b.co', password: 'x'.repeat(12) },
  ],
];

describe('api schemas (TC-03 support)', () => {
  for (const [name, schema, good, bad] of cases) {
    it(`${name}: accepts valid, rejects invalid`, () => {
      expect(() => schema.parse(good)).not.toThrow();
      expect(schema.safeParse(bad).success).toBe(false);
    });
  }

  it('error envelope and statuses cover every code', () => {
    for (const c of ERROR_CODES) expect(ERROR_HTTP_STATUS[c]).toBeGreaterThanOrEqual(400);
    expect(ErrorEnvelopeSchema.safeParse({ error: { code: 'LOCKED', message: 'x' } }).success).toBe(
      true,
    );
    expect(ErrorEnvelopeSchema.safeParse({ error: { code: 'NOPE', message: 'x' } }).success).toBe(
      false,
    );
    expect(ERROR_HTTP_STATUS.LOCKED).toBe(423);
  });

  it('P-5: me carries challenge exactly when PENDING_DOMAIN', () => {
    const verifier = {
      id: uuid,
      name: 'Acme',
      domain: 'acme.example',
      state: 'PENDING_DOMAIN' as const,
    };
    const challenge = {
      dnsName: '_proofpass-challenge.acme.example',
      dnsValue: 'proofpass-verify=t',
      httpUrl: 'https://acme.example/.well-known/proofpass-verification.txt',
      httpBody: 'proofpass-verify=t',
    };
    expect(
      P.MeResponse.safeParse({ email: 'a@b.co', role: 'VERIFIER', verifier, challenge }).success,
    ).toBe(true);
    expect(P.MeResponse.safeParse({ email: 'a@b.co', role: 'VERIFIER', verifier }).success).toBe(
      false,
    );
    expect(
      P.MeResponse.safeParse({
        email: 'a@b.co',
        role: 'VERIFIER',
        verifier: { ...verifier, state: 'ACTIVE' },
        challenge,
      }).success,
    ).toBe(false);
    expect(P.MeResponse.safeParse({ email: 'a@b.co', role: 'ADMIN' }).success).toBe(true);
  });

  it('P-4: ageOver18 false is a VERIFIED result', () => {
    const base = {
      id: id22,
      state: 'COMPLETED',
      outcome: 'VERIFIED',
      outcomeCode: 'OK',
      lastErrorCode: null,
      attempts: 1,
      disclosedClaims: { ageOver18: false },
      issuerName: 'Demo College',
      assurance: 'ISSUED_BY_INSTITUTION',
      checks: [],
      purpose: 'Age check (18+)',
      requiredClaims: ['ageOver18'],
      optionalClaims: [],
      expiresAt: iso,
      completedAt: iso,
    };
    expect(P.VerifierRequestResponse.parse(base).disclosedClaims).toEqual({ ageOver18: false });
  });

  it('P-2: credential detail anchorTx is a per-credential tx or null', () => {
    const d = {
      id: uuid,
      member: { memberRef: 'R1', displayName: 'Demo' },
      vct,
      claims: { currentStudent: true },
      state: 'ISSUED',
      channel: 'DIGITAL',
      statusIdx: 0,
      issuedAt: iso,
      expiresAt: iso,
      revokedAt: null,
      revocationReason: null,
      anchorTx: null,
      offer: { id: id22, state: 'REDEEMED', expiresAt: iso, docId: null },
    };
    expect(I.CredentialDetailResponse.safeParse(d).success).toBe(true);
    expect(I.CredentialDetailResponse.safeParse({ ...d, anchorTx: '0x1' }).success).toBe(false);
  });

  it('P-6: audit action lists have no duplicates', () => {
    expect(new Set(I.ISSUER_AUDIT_ACTIONS).size).toBe(I.ISSUER_AUDIT_ACTIONS.length);
    expect(new Set(P.PLATFORM_AUDIT_ACTIONS).size).toBe(P.PLATFORM_AUDIT_ACTIONS.length);
  });
});
