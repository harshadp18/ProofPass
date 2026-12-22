import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  VCT,
  createPresentation,
  generateP256,
  rejected,
  verifySdJwtPresentation,
  b64uEncodeString,
  type IssuerKind,
  type JWK,
  type VerifyDeps,
} from '../src/index';
import {
  AUD,
  NONCE,
  NOW,
  decodePart,
  deps,
  issue,
  request,
  setup,
  signRaw,
  unsigned,
} from './helpers';

const present = (
  cred: string,
  disclose: string[],
  key: JWK,
  o: Partial<{ aud: string; nonce: string; now: number }> = {},
) =>
  createPresentation({
    credential: cred,
    disclose,
    holderPrivateJwk: key,
    audience: o.aud ?? AUD,
    nonce: o.nonce ?? NONCE,
    now: o.now ?? NOW,
  });

const run = (
  presentation: string,
  d: VerifyDeps,
  req = request(['currentStudent'], ['institutionName']),
  now = NOW,
) => verifySdJwtPresentation({ presentation, request: req, now }, d);

describe('verification (§5.6)', () => {
  it('TC-05: zero optional claims verifies VERIFIED', async () => {
    const s = await setup();
    const r = await run(
      await present(await issue(s), ['currentStudent'], s.holder.privateJwk),
      deps(s),
    );
    expect(r).toMatchObject({
      ok: true,
      outcome: 'VERIFIED',
      code: 'OK',
      disclosedClaims: { currentStudent: true },
    });
  });

  it('P-4: ageOver18 false is VERIFIED with the boolean disclosed', async () => {
    const s = await setup();
    const cred = await issue(s, VCT.MEMBERSHIP);
    const req = request(['ageOver18'], [], [VCT.STUDENT_ENROLMENT, VCT.EMPLOYMENT, VCT.MEMBERSHIP]);
    const r = await run(await present(cred, ['ageOver18'], s.holder.privateJwk), deps(s), req);
    expect(r).toMatchObject({
      outcome: 'VERIFIED',
      code: 'OK',
      disclosedClaims: { ageOver18: false },
    });
  });

  it('TC-07: tampered disclosure value → BAD_DISCLOSURE', async () => {
    const s = await setup();
    const pres = await present(await issue(s), ['currentStudent'], s.holder.privateJwk);
    const [jwt, disc] = pres.split('~') as [string, string, string];
    const [salt] = JSON.parse(Buffer.from(disc, 'base64url').toString()) as [string];
    const forged = b64uEncodeString(JSON.stringify([salt, 'currentStudent', false]));
    // Step 12 runs before the holder proof (step 13), so the KB-JWT is irrelevant here.
    const kb = pres.split('~')[2]!;
    const r = await run(`${jwt}~${forged}~${kb}`, deps(s));
    expect(r).toMatchObject({ outcome: 'REJECTED', code: 'BAD_DISCLOSURE' });
  });

  it('TC-08 / TC-09: disclosure not in _sd, duplicate disclosure → BAD_DISCLOSURE', async () => {
    const s = await setup();
    const cred = await issue(s);
    const other = await issue(s);
    const pres = await present(cred, ['currentStudent'], s.holder.privateJwk);
    const [jwt, disc, kb] = pres.split('~') as [string, string, string];
    const foreign = other.split('~')[1]!;
    expect(await run(`${jwt}~${disc}~${foreign}~${kb}`, deps(s))).toMatchObject({
      code: 'BAD_DISCLOSURE',
    });
    expect(await run(`${jwt}~${disc}~${disc}~${kb}`, deps(s))).toMatchObject({
      code: 'BAD_DISCLOSURE',
    });
  });

  it('TC-10 / TC-11 / TC-12: bad issuer headers → BAD_ISSUER_HEADER', async () => {
    const s = await setup();
    const pres = await present(await issue(s), ['currentStudent'], s.holder.privateJwk);
    const [jwt, ...rest] = pres.split('~');
    const header = decodePart(jwt!, 0);
    const payload = decodePart(jwt!, 1);
    const swap = (j: string) => [j, ...rest].join('~');
    const headers: Record<string, unknown>[] = [
      { ...header, alg: 'HS256' },
      { ...header, alg: 'ES384' },
      { ...header, typ: 'vc+sd-jwt' },
      { ...header, typ: 'JWT' },
      { ...header, jwk: s.holder.publicJwk },
      { ...header, jku: 'https://evil.example/jwks' },
      { ...header, kid: '' },
    ];
    expect(await run(swap(unsigned({ ...header, alg: 'none' }, payload)), deps(s))).toMatchObject({
      code: 'BAD_ISSUER_HEADER',
    });
    for (const h of headers) {
      const forged =
        h.alg === 'ES256' ? await signRaw(h, payload, s.issuer.privateJwk) : unsigned(h, payload);
      expect(await run(swap(forged), deps(s)), JSON.stringify(h)).toMatchObject({
        outcome: 'REJECTED',
        code: 'BAD_ISSUER_HEADER',
      });
    }
  });

  it('TC-13: KB-JWT signed by a different key → BAD_HOLDER_PROOF', async () => {
    const s = await setup();
    const stranger = await generateP256();
    expect(
      await run(await present(await issue(s), ['currentStudent'], stranger.privateJwk), deps(s)),
    ).toMatchObject({ code: 'BAD_HOLDER_PROOF' });
  });

  it('TC-14: wrong aud / nonce / stale iat', async () => {
    const s = await setup();
    const cred = await issue(s);
    const k = s.holder.privateJwk;
    expect(
      await run(
        await present(cred, ['currentStudent'], k, { aud: 'https://evil.example' }),
        deps(s),
      ),
    ).toMatchObject({ code: 'AUDIENCE_MISMATCH' });
    expect(
      await run(await present(cred, ['currentStudent'], k, { nonce: 'q'.repeat(43) }), deps(s)),
    ).toMatchObject({ code: 'NONCE_MISMATCH' });
    expect(
      await run(await present(cred, ['currentStudent'], k, { now: NOW - 121 }), deps(s)),
    ).toMatchObject({ code: 'HOLDER_PROOF_STALE' });
    expect(
      await run(await present(cred, ['currentStudent'], k, { now: NOW + 120 }), deps(s)),
    ).toMatchObject({ code: 'OK' });
  });

  it('TC-15: sd_hash over different disclosures → SD_HASH_MISMATCH', async () => {
    const s = await setup();
    const cred = await issue(s);
    const full = await present(cred, ['currentStudent', 'institutionName'], s.holder.privateJwk);
    const parts = full.split('~');
    const kb = parts[3]!;
    const dropped = `${parts[0]}~${parts[1]}~${kb}`;
    expect(await run(dropped, deps(s))).toMatchObject({ code: 'SD_HASH_MISMATCH' });
  });

  it('TC-16: expired credential → CREDENTIAL_EXPIRED; not yet valid → CREDENTIAL_NOT_YET_VALID', async () => {
    const s = await setup();
    const later = NOW + 181 * 86400;
    expect(
      await run(
        await present(await issue(s), ['currentStudent'], s.holder.privateJwk, { now: later }),
        deps(s),
        undefined,
        later,
      ),
    ).toMatchObject({ code: 'CREDENTIAL_EXPIRED' });
    const future = NOW + 3 * 86400;
    expect(
      await run(
        await present(
          await issue(s, VCT.STUDENT_ENROLMENT, future),
          ['currentStudent'],
          s.holder.privateJwk,
        ),
        deps(s),
      ),
    ).toMatchObject({ code: 'CREDENTIAL_NOT_YET_VALID' });
  });

  it('status, type, request-claim and dependency outcomes', async () => {
    const s = await setup();
    const cred = await issue(s);
    const pres = await present(cred, ['currentStudent'], s.holder.privateJwk);
    expect(await run(pres, deps(s, 1))).toMatchObject({ code: 'CREDENTIAL_REVOKED' });
    expect(await run(pres, deps(s, 2))).toMatchObject({ code: 'CREDENTIAL_SUSPENDED' });
    expect(await run(pres, deps(s, 3))).toMatchObject({ code: 'BAD_STATUS_LIST' });
    expect(await run(pres, deps(s), request(['degreeAwarded'], [], [VCT.DEGREE]))).toMatchObject({
      code: 'WRONG_CREDENTIAL_TYPE',
    });
    expect(await run(pres, deps(s), request(['currentStudent', 'programme']))).toMatchObject({
      outcome: 'INCOMPLETE',
      code: 'REQUIRED_CLAIM_MISSING',
    });
    const extra = await present(cred, ['currentStudent', 'programme'], s.holder.privateJwk);
    expect(await run(extra, deps(s))).toMatchObject({ code: 'UNREQUESTED_DISCLOSURE' });
    const down: VerifyDeps = {
      ...deps(s),
      resolveStatus: async () => ({
        ok: false,
        outcome: 'UNABLE_TO_VERIFY',
        code: 'STATUS_UNAVAILABLE',
      }),
    };
    expect(await run(pres, down)).toMatchObject({
      outcome: 'UNABLE_TO_VERIFY',
      code: 'STATUS_UNAVAILABLE',
    });
    const untrusted: VerifyDeps = {
      ...deps(s),
      resolveIssuerKey: async () => rejected('ISSUER_NOT_REGISTERED'),
    };
    expect(await run(pres, untrusted)).toMatchObject({ code: 'ISSUER_NOT_REGISTERED' });
    expect(await run('x'.repeat(32769), deps(s))).toMatchObject({ code: 'PRESENTATION_TOO_LARGE' });
    expect(await run('justonepart', deps(s))).toMatchObject({ code: 'MALFORMED_PRESENTATION' });
  });

  it('step 18 hook: not acquired stops before status', async () => {
    const s = await setup();
    let statusCalled = false;
    const d: VerifyDeps = {
      ...deps(s),
      resolveStatus: async () => ((statusCalled = true), { ok: true, value: 0 }),
    };
    const pres = await present(await issue(s), ['currentStudent'], s.holder.privateJwk);
    const r = await verifySdJwtPresentation(
      {
        presentation: pres,
        request: request(['currentStudent']),
        now: NOW,
        acquire: async () => false,
      },
      d,
    );
    expect(r).toEqual({ ok: false, notAcquired: true });
    expect(statusCalled).toBe(false);
  });
});

describe('TC-06 vectors', () => {
  const file = JSON.parse(
    readFileSync(new URL('./vectors/vectors.json', import.meta.url), 'utf8'),
  ) as {
    issuer: { iss: string; kid: string; publicJwk: JWK };
    vectors: {
      name: string;
      presentation: string;
      request: Parameters<typeof request> extends never ? never : ReturnType<typeof request>;
      now: number;
      expected: { outcome: string; code: string };
      issuerKind?: IssuerKind;
      acceptTestEvidence?: boolean;
    }[];
  };
  const d: VerifyDeps = {
    resolveIssuerKey: async (iss, kid) =>
      iss === file.issuer.iss && kid === file.issuer.kid
        ? { ok: true, publicJwk: file.issuer.publicJwk }
        : rejected('UNKNOWN_SIGNING_KEY'),
    resolveStatus: async () => ({ ok: true, value: 0 }),
  };
  it('has one valid vector per seeded policy and the offline failure steps', () => {
    expect(file.vectors.filter((v) => v.expected.outcome === 'VERIFIED')).toHaveLength(13);
    expect(file.vectors.length).toBeGreaterThanOrEqual(13 + 13);
  });
  for (const v of file.vectors) {
    it(v.name, async () => {
      const r = await verifySdJwtPresentation(
        { presentation: v.presentation, request: v.request, now: v.now },
        {
          ...d,
          ...(v.issuerKind ? { issuerKind: () => v.issuerKind } : {}),
          acceptTestEvidence: v.acceptTestEvidence,
        },
      );
      expect({
        outcome: 'outcome' in r ? r.outcome : null,
        code: 'code' in r ? r.code : null,
      }).toEqual(v.expected);
    });
  }
});
