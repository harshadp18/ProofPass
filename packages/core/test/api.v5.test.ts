import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ERROR_CODES,
  ERROR_HTTP_STATUS,
  EXTENSION_ERROR_CODES,
  EXT_SITES,
  ISSUER_AUDIT_ACTIONS,
  PLATFORM_AUDIT_ACTIONS,
  SEED_POLICIES,
  VCT,
  VERIFICATION_CODES,
  WALLET_ERROR_CODES,
  bridgeApi as B,
  extensionApi as X,
  findExtSite,
  issuerApi as I,
  latestPolicy,
  messageForCode,
  outcomeForCode,
  platformApi as P,
} from '../src/index';

const id22 = 'A'.repeat(22);
const b43 = 'A'.repeat(43);
const hex64 = 'a'.repeat(64);
const iso = '2026-12-22T10:00:00.000Z';
const uuid = '123e4567-e89b-42d3-a456-426614174000';
const spec = readFileSync(new URL('../../../docs/SPEC.md', import.meta.url), 'utf8');

/** Actions of `CHECK (action IN (…))` in the DDL of `<schema>.audit_log`. */
const checkList = (schema: string) =>
  spec
    .split(`CREATE TABLE ${schema}.audit_log`)[1]!
    .match(/action IN \(([^)]*)\)/)![1]!
    .split(',')
    .map((s) => s.trim().slice(1, -1));

/** Back-ticked comma-separated catalogue that follows `label` in §8.3. */
const catalogue = (label: string) =>
  spec
    .split(label)[1]!
    .match(/`([A-Z_, ]+)`/)![1]!
    .split(', ');

describe('v5.0 catalogues equal the SPEC', () => {
  it('audit actions equal the CHECK lists of §7.1 and §7.2', () => {
    expect([...ISSUER_AUDIT_ACTIONS]).toEqual(checkList('issuer'));
    expect([...PLATFORM_AUDIT_ACTIONS]).toEqual(checkList('platform'));
    expect(I.ISSUER_AUDIT_ACTIONS).toBe(ISSUER_AUDIT_ACTIONS);
    expect(P.PLATFORM_AUDIT_ACTIONS).toBe(PLATFORM_AUDIT_ACTIONS);
  });

  it('error, wallet, extension and verification codes equal §8.3', () => {
    expect([...ERROR_CODES]).toEqual(
      catalogue('## 8.3 Error code catalogue (`packages/core/src/api/errors.ts`)'),
    );
    expect([...WALLET_ERROR_CODES]).toEqual(catalogue('never sent over the network): '));
    expect([...EXTENSION_ERROR_CODES]).toEqual(catalogue('Extension-local: '));
    expect([...VERIFICATION_CODES]).toEqual(catalogue('Verification codes (`outcome.ts`): '));
  });

  it('new codes have the right status, outcome and message', () => {
    expect(ERROR_HTTP_STATUS.STATUS_LIST_FULL).toBe(503);
    expect(ERROR_HTTP_STATUS.EXT_SITE_NOT_ALLOWED).toBe(400);
    expect(ERROR_HTTP_STATUS.BAD_RETURN_URL).toBe(400);
    expect(ERROR_HTTP_STATUS.METHOD_NOT_ALLOWED).toBe(405);
    expect(outcomeForCode('VCT_NOT_ALLOWED_FOR_ISSUER')).toBe('REJECTED');
    expect(outcomeForCode('TEST_EVIDENCE_NOT_ACCEPTED')).toBe('REJECTED');
    expect(messageForCode('VCT_NOT_ALLOWED_FOR_ISSUER')).toBe(
      'This issuer is not allowed to issue this type of credential.',
    );
    expect(messageForCode('TEST_EVIDENCE_NOT_ACCEPTED')).toBe(
      'This credential comes from a test document and is not accepted here.',
    );
  });
});

describe('bridge schemas (§8.1.9)', () => {
  it('requests need consent, a proof and only the listed fields', () => {
    const aadhaar = { qr: '1'.repeat(500), proof: 'a.b.c', consent: true };
    const ok = (o: object) => B.AttestAadhaarRequest.safeParse({ ...aadhaar, ...o }).success;
    expect(ok({})).toBe(true);
    expect(ok({ consent: false })).toBe(false);
    expect(ok({ proof: undefined })).toBe(false);
    expect(ok({ proof: 'x'.repeat(4097) })).toBe(false);
    expect(ok({ qr: '1'.repeat(499) })).toBe(false);
    expect(ok({ qr: '1'.repeat(7090) })).toBe(false);
    expect(ok({ qr: 'https://example.com/'.padEnd(600, 'a') })).toBe(false);
    expect(ok({ name: 'x' })).toBe(false);
    expect(B.AttestMarksheetFields.safeParse({ proof: 'p', consent: 'true' }).success).toBe(true);
    expect(B.AttestMarksheetFields.safeParse({ proof: 'p', consent: 'false' }).success).toBe(false);
    expect(
      B.AttestSignedQrRequest.safeParse({ payload: 'x'.repeat(8193), proof: 'p', consent: true })
        .success,
    ).toBe(false);
    expect(B.AttestNonceResponse.safeParse({ cNonce: b43, expiresAt: iso }).success).toBe(true);
  });

  it('only CRYPTO_VERIFIED / OK can carry a credential', () => {
    const minted = {
      minted: true,
      verdict: 'CRYPTO_VERIFIED',
      reason: 'OK',
      evidence: 'TEST',
      signerLabel: 'ProofPass test key',
      vct: VCT.AADHAAR_QR,
      credentialId: uuid,
      credential: 'a~b~',
      expiresAt: iso,
    };
    expect(B.AttestResponse.safeParse(minted).success).toBe(true);
    expect(B.AttestResponse.safeParse({ ...minted, verdict: 'TAMPERED_SIGNATURE' }).success).toBe(
      false,
    );
    expect(B.AttestResponse.safeParse({ ...minted, reason: 'CLAIMS_INCOMPLETE' }).success).toBe(
      false,
    );
    const refused = {
      minted: false,
      verdict: 'TAMPERED_SIGNATURE',
      reason: 'DIGEST_MISMATCH',
      evidence: null,
      signerLabel: null,
    };
    expect(B.AttestResponse.safeParse(refused).success).toBe(true);
    expect(B.AttestResponse.parse({ ...refused, credential: 'a~b~' })).not.toHaveProperty(
      'credential',
    );
  });

  it('attestation rows have no room for claim values', () => {
    const row = {
      credentialId: uuid,
      vct: VCT.MARKSHEET,
      statusIndex: 5,
      state: 'ISSUED',
      anchorTx: null,
      createdAt: iso,
      expiresAt: iso,
    };
    expect(B.AttestationItem.safeParse(row).success).toBe(true);
    expect(B.AttestationItem.safeParse({ ...row, name: 'x' }).success).toBe(false);
    expect(B.AttestationItem.safeParse({ ...row, vct: VCT.DEGREE }).success).toBe(false);
  });
});

describe('extension schemas and sites (§8.2.6)', () => {
  it('create and result', () => {
    const body = {
      adapterId: 'unsobered',
      siteOrigin: 'https://unsobered.com',
      state: b43,
      nonceHash: hex64,
    };
    expect(X.ExtCreateRequest.safeParse(body).success).toBe(true);
    expect(X.ExtCreateRequest.safeParse({ ...body, nonceHash: b43 }).success).toBe(false);
    expect(X.ExtCreateRequest.safeParse({ ...body, policyId: 'x' }).success).toBe(false);
    expect(X.ExtResultRequest.safeParse({ nonce: b43 }).success).toBe(true);
    expect(X.ExtResultResponse.safeParse({ state: 'PENDING', receipt: null }).success).toBe(true);
    expect(
      X.ExtCreateResponse.safeParse({
        requestId: id22,
        walletUrl: `https://platform.example/wallet/r/${id22}`,
        expiresAt: iso,
      }).success,
    ).toBe(true);
  });

  it('every site is a bare https origin whose latest policy requires exactly its claim', () => {
    for (const s of EXT_SITES) {
      expect(new URL(s.origin).origin).toBe(s.origin);
      expect(s.origin.startsWith('https://')).toBe(true);
      expect(latestPolicy(SEED_POLICIES, s.policyId)?.requiredClaims).toEqual([s.claim]);
      expect(findExtSite(s.adapterId, s.origin)).toBe(s);
    }
    expect(findExtSite('unsobered', 'https://evil.example')).toBeUndefined();
    expect(findExtSite('unsobered', 'https://unsobered.com/')).toBeUndefined();
    expect(findExtSite('other', 'https://unsobered.com')).toBeUndefined();
  });
});

describe('platform additions (§8.2.4, §8.2.5)', () => {
  it('returnUrl and state come together', () => {
    const base = { policyId: 'age-over-18', optionalClaims: [] };
    const returnUrl = 'https://democinema.example/verify/callback';
    const ok = (o: object) => P.CreateRequestBody.safeParse({ ...base, ...o }).success;
    expect(ok({})).toBe(true);
    expect(ok({ returnUrl, state: b43 })).toBe(true);
    expect(ok({ returnUrl })).toBe(false);
    expect(ok({ state: b43 })).toBe(false);
    expect(ok({ returnUrl: 'https://x.example/'.padEnd(513, 'a'), state: b43 })).toBe(false);
  });

  it('v4.2 response bodies still parse, with defaults for the new fields', () => {
    expect(
      P.PresentationResponse.parse({
        outcome: 'VERIFIED',
        code: 'OK',
        retryAllowed: false,
        verifierName: 'V',
        disclosedClaimNames: [],
      }).returnTo,
    ).toBeNull();
    expect(P.DeclineResponse.parse({}).returnTo).toBeNull();
    const wallet = P.WalletRequestResponse.parse({
      requestId: id22,
      state: 'PENDING',
      verifier: {
        id: uuid,
        name: 'V',
        domain: 'v.example',
        domainVerified: true,
        state: 'ACTIVE',
      },
      purpose: 'p',
      policy: { id: 'age-over-18', version: 1, policyHash: hex64 },
      vcts: [VCT.EMPLOYMENT],
      requiredClaims: ['ageOver18'],
      optionalClaims: [],
      nonce: b43,
      audience: 'a',
      responseUri: 'r',
      expiresAt: iso,
    });
    expect(wallet).toMatchObject({ channel: 'QR', siteOrigin: null });
    const result = P.VerifierRequestResponse.parse({
      id: id22,
      state: 'COMPLETED',
      outcome: 'REJECTED',
      outcomeCode: 'CREDENTIAL_REVOKED',
      lastErrorCode: null,
      attempts: 1,
      disclosedClaims: {},
      issuerName: null,
      assurance: 'DOCUMENT_ATTESTED',
      checks: [{ id: 'policy', label: 'Only requested information', passed: null }],
      purpose: 'p',
      requiredClaims: ['ageOver18'],
      optionalClaims: [],
      expiresAt: iso,
      completedAt: iso,
    });
    expect(result).toMatchObject({ evidence: null, receipt: null });
  });

  it('BRIDGE is accepted as an issuer kind', () => {
    expect(
      P.IssuerResolveResponse.safeParse({
        origin: 'https://b.example',
        name: 'ProofPass Document Bridge',
        kind: 'BRIDGE',
        state: 'ACTIVE',
      }).success,
    ).toBe(true);
  });
});
