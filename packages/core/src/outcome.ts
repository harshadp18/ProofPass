import { z } from 'zod';

export const OUTCOMES = ['VERIFIED', 'INCOMPLETE', 'REJECTED', 'UNABLE_TO_VERIFY'] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OutcomeSchema = z.enum(OUTCOMES);

/** Outcomes a finalised request can store (UNABLE_TO_VERIFY is never final, §7.4). */
export const FINAL_OUTCOMES = ['VERIFIED', 'INCOMPLETE', 'REJECTED'] as const;

export const VERIFICATION_CODES = [
  'OK',
  'PRESENTATION_TOO_LARGE',
  'MALFORMED_PRESENTATION',
  'BAD_ISSUER_HEADER',
  'BAD_CREDENTIAL_PAYLOAD',
  'ISSUER_NOT_REGISTERED',
  'ISSUER_INACTIVE_ONCHAIN',
  'CHAIN_UNAVAILABLE',
  'ISSUER_METADATA_UNAVAILABLE',
  'ISSUER_URL_NOT_REGISTERED',
  'UNKNOWN_SIGNING_KEY',
  'SIGNING_KEY_NOT_AUTHORISED',
  'BAD_ISSUER_SIGNATURE',
  'CREDENTIAL_NOT_YET_VALID',
  'CREDENTIAL_EXPIRED',
  'WRONG_CREDENTIAL_TYPE',
  'BAD_DISCLOSURE',
  'BAD_HOLDER_PROOF',
  'AUDIENCE_MISMATCH',
  'NONCE_MISMATCH',
  'HOLDER_PROOF_STALE',
  'SD_HASH_MISMATCH',
  'REQUEST_ALREADY_USED',
  'STATUS_URI_NOT_ALLOWED',
  'STATUS_UNAVAILABLE',
  'STATUS_STALE',
  'BAD_STATUS_LIST',
  'STATUS_ANCHOR_MISMATCH',
  'CREDENTIAL_REVOKED',
  'CREDENTIAL_SUSPENDED',
  'UNREQUESTED_DISCLOSURE',
  'REQUIRED_CLAIM_MISSING',
  'HOLDER_DECLINED',
  'VCT_NOT_ALLOWED_FOR_ISSUER',
  'TEST_EVIDENCE_NOT_ACCEPTED',
] as const;
export type VerificationCode = (typeof VERIFICATION_CODES)[number];
export const VerificationCodeSchema = z.enum(VERIFICATION_CODES);

const UNABLE: readonly VerificationCode[] = [
  'CHAIN_UNAVAILABLE',
  'ISSUER_METADATA_UNAVAILABLE',
  'STATUS_UNAVAILABLE',
  'STATUS_STALE',
  'STATUS_ANCHOR_MISMATCH',
];
const INCOMPLETE: readonly VerificationCode[] = ['REQUIRED_CLAIM_MISSING', 'HOLDER_DECLINED'];

/**
 * Outcome implied by a code. `ageOver18: false` is not a failure code: a presentation that
 * discloses it is `VERIFIED` / `OK` and the verifier reads the boolean (SPEC §5.6 step 22, P-4).
 */
export function outcomeForCode(code: VerificationCode): Outcome {
  if (code === 'OK') return 'VERIFIED';
  if (UNABLE.includes(code)) return 'UNABLE_TO_VERIFY';
  if (INCOMPLETE.includes(code)) return 'INCOMPLETE';
  return 'REJECTED';
}

export type OutcomeTone = 'green' | 'amber' | 'grey' | 'red';

export interface OutcomeMessage {
  message: string;
  tone: OutcomeTone;
}

const m = (message: string, tone: OutcomeTone): OutcomeMessage => ({ message, tone });
const NOT_FOR_REQUEST = m('This proof was not created for this request.', 'red');
const NOT_TRUSTED = m('The issuer is not trusted.', 'red');
const COULD_NOT_CHECK = m(
  'Could not complete the checks right now. Nothing was accepted. Try again.',
  'grey',
);

/** User-facing messages (SPEC §8.3). Every code has one. */
export const OUTCOME_MESSAGES: Record<VerificationCode, OutcomeMessage> = Object.fromEntries(
  VERIFICATION_CODES.map((c) => [c, m('The proof is invalid.', 'red')]),
) as Record<VerificationCode, OutcomeMessage>;

Object.assign(OUTCOME_MESSAGES, {
  OK: m('Proof verified.', 'green'),
  REQUIRED_CLAIM_MISSING: m('The person did not share the required information.', 'amber'),
  HOLDER_DECLINED: m('The person did not share the required information.', 'amber'),
  CREDENTIAL_REVOKED: m('The issuer has revoked this credential.', 'red'),
  CREDENTIAL_SUSPENDED: m('The issuer has suspended this credential.', 'red'),
  CREDENTIAL_EXPIRED: m(
    'The credential has expired. Ask the person to get a new one from their issuer.',
    'amber',
  ),
  WRONG_CREDENTIAL_TYPE: m('This credential type is not accepted for this request.', 'red'),
  REQUEST_ALREADY_USED: NOT_FOR_REQUEST,
  NONCE_MISMATCH: NOT_FOR_REQUEST,
  AUDIENCE_MISMATCH: NOT_FOR_REQUEST,
  HOLDER_PROOF_STALE: NOT_FOR_REQUEST,
  ISSUER_NOT_REGISTERED: NOT_TRUSTED,
  ISSUER_INACTIVE_ONCHAIN: NOT_TRUSTED,
  SIGNING_KEY_NOT_AUTHORISED: NOT_TRUSTED,
  UNKNOWN_SIGNING_KEY: NOT_TRUSTED,
  ISSUER_URL_NOT_REGISTERED: NOT_TRUSTED,
  VCT_NOT_ALLOWED_FOR_ISSUER: m(
    'This issuer is not allowed to issue this type of credential.',
    'red',
  ),
  TEST_EVIDENCE_NOT_ACCEPTED: m(
    'This credential comes from a test document and is not accepted here.',
    'red',
  ),
  CHAIN_UNAVAILABLE: COULD_NOT_CHECK,
  ISSUER_METADATA_UNAVAILABLE: COULD_NOT_CHECK,
  STATUS_UNAVAILABLE: COULD_NOT_CHECK,
  STATUS_STALE: COULD_NOT_CHECK,
  STATUS_ANCHOR_MISMATCH: COULD_NOT_CHECK,
} satisfies Partial<Record<VerificationCode, OutcomeMessage>>);

export function messageForCode(code: VerificationCode): string {
  return OUTCOME_MESSAGES[code].message;
}
