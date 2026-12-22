/** Verification Receipt (SPEC §5.15): the platform's verdict, signed for whoever asked. */
import { CompactSign, compactVerify, type JWK } from 'jose';
import { z } from 'zod';
import { AssuranceSchema, ClaimRecord, EvidenceSchema, Id22 } from './api/common';
import type { ReceiptJwksResponse } from './api/extension';
import { FinalOutcome, RequestChannel } from './api/platform';
import { utf8Encode } from './encoding';
import { timingSafeEqualStr } from './hash';
import { assertP256PublicJwk, importEs256, publicJwkFrom, thumbprint } from './keys';
import { VerificationCodeSchema } from './outcome';
import { SdJwtError } from './sdjwt/errors';
import { parseCompactJwt } from './sdjwt/parse';

export const RECEIPT_TYP = 'pp-receipt+jwt';
export const RECEIPT_LIFETIME = 120;
const RECEIPT_SKEW = 60;
const HEX64 = /^[0-9a-f]{64}$/;

/** Strict: no credential, holder key, status index or issuer name can be added. */
export const ReceiptPayload = z
  .object({
    iss: z.string(),
    /** Site origin for EXTENSION, otherwise `https://<verifier domain>`. */
    aud: z.string(),
    iat: z.number().int(),
    exp: z.number().int(),
    /** The request id. */
    jti: Id22,
    channel: RequestChannel,
    policy: z
      .object({
        id: z.string(),
        version: z.number().int().positive(),
        policyHash: z.string().regex(HEX64),
      })
      .strict(),
    outcome: FinalOutcome,
    code: VerificationCodeSchema,
    disclosedClaims: ClaimRecord,
    assurance: AssuranceSchema.nullable(),
    evidence: EvidenceSchema.nullable(),
    /** sha256 hex of the requester's nonce, or null. */
    nonceHash: z.string().regex(HEX64).nullable(),
  })
  .strict()
  .refine((r) => r.outcome === 'VERIFIED' || Object.keys(r.disclosedClaims).length === 0, {
    message: 'disclosedClaims must be empty unless VERIFIED',
    path: ['disclosedClaims'],
  });
export type ReceiptPayload = z.infer<typeof ReceiptPayload>;

export type ReceiptInput = Omit<ReceiptPayload, 'iat' | 'exp'>;

/** Signs a receipt valid for 120 s. `disclosedClaims` is dropped unless the outcome is VERIFIED. */
export async function signReceipt(
  input: ReceiptInput,
  key: { privateJwk: JWK; now: number },
): Promise<string> {
  const payload = ReceiptPayload.parse({
    ...input,
    iat: key.now,
    exp: key.now + RECEIPT_LIFETIME,
    disclosedClaims: input.outcome === 'VERIFIED' ? input.disclosedClaims : {},
  });
  const kid = await thumbprint(publicJwkFrom(key.privateJwk));
  return new CompactSign(utf8Encode(JSON.stringify(payload)))
    .setProtectedHeader({ alg: 'ES256', typ: RECEIPT_TYP, kid })
    .sign(await importEs256(key.privateJwk));
}

/** Body of the public receipt key endpoint (§8.2.7). */
export async function receiptJwks(privateJwk: JWK): Promise<ReceiptJwksResponse> {
  const { x, y } = publicJwkFrom(privateJwk);
  const kid = await thumbprint({ kty: 'EC', crv: 'P-256', x, y });
  return {
    keys: [{ kty: 'EC', crv: 'P-256', x: x!, y: y!, kid, use: 'sig', alg: 'ES256' }],
  };
}

export interface ReceiptExpectation {
  jwks: { keys: readonly JWK[] };
  iss: string;
  aud: string;
  requestId: string;
  nonceHash: string | null;
  /** Seconds since epoch. */
  now: number;
}

/** Checks in the order of §5.15. Any failure throws SdJwtError('BAD_RECEIPT'). */
export async function verifyReceipt(
  jwt: string,
  expected: ReceiptExpectation,
): Promise<ReceiptPayload> {
  try {
    const { header, payload } = parseCompactJwt(jwt);
    must(header.alg === 'ES256');
    must(header.typ === RECEIPT_TYP);
    const jwk = expected.jwks.keys.find((k) => k.kid !== undefined && k.kid === header.kid);
    must(jwk !== undefined);
    const publicJwk = publicJwkFrom(jwk);
    assertP256PublicJwk(publicJwk);
    await compactVerify(jwt, await importEs256(publicJwk), { algorithms: ['ES256'] });
    must(payload.iss === expected.iss);
    must(payload.aud === expected.aud);
    must(payload.jti === expected.requestId);
    must(
      typeof payload.nonceHash === 'string' && expected.nonceHash !== null
        ? timingSafeEqualStr(payload.nonceHash, expected.nonceHash)
        : payload.nonceHash === expected.nonceHash,
    );
    const receipt = ReceiptPayload.parse(payload);
    must(receipt.iat <= expected.now + RECEIPT_SKEW);
    must(receipt.exp > expected.now);
    return receipt;
  } catch {
    throw new SdJwtError('BAD_RECEIPT');
  }
}

function must(ok: boolean): asserts ok {
  if (!ok) throw new Error('receipt check failed');
}
