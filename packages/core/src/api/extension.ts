/** Extension endpoints and receipt keys (SPEC §8.2.6, §8.2.7, F-29). */
import { z } from 'zod';
import { B64u43, Id22, Iso } from './common';
import { RequestState } from './platform';

export const ExtCreateRequest = z
  .object({
    adapterId: z.string().max(40),
    siteOrigin: z.url().max(200),
    state: B64u43,
    /** sha256 hex of the extension's nonce. */
    nonceHash: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export type ExtCreateRequest = z.infer<typeof ExtCreateRequest>;
export const ExtCreateResponse = z.object({ requestId: Id22, walletUrl: z.url(), expiresAt: Iso });
export type ExtCreateResponse = z.infer<typeof ExtCreateResponse>;

export const ExtResultRequest = z.object({ nonce: B64u43 }).strict();
export type ExtResultRequest = z.infer<typeof ExtResultRequest>;
export const ExtResultResponse = z.object({
  state: RequestState,
  /** §5.15, only for COMPLETED and DECLINED. */
  receipt: z.string().nullable(),
});
export type ExtResultResponse = z.infer<typeof ExtResultResponse>;

/** `GET /.well-known/proofpass-receipt-jwks.json`. Strict, so a private member never passes. */
export const ReceiptJwksResponse = z.object({
  keys: z
    .array(
      z
        .object({
          kty: z.literal('EC'),
          crv: z.literal('P-256'),
          x: B64u43,
          y: B64u43,
          kid: B64u43,
          use: z.literal('sig'),
          alg: z.literal('ES256'),
        })
        .strict(),
    )
    .min(1),
});
export type ReceiptJwksResponse = z.infer<typeof ReceiptJwksResponse>;
