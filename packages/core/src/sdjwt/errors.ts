import type { Outcome, VerificationCode } from '../outcome';

export class SdJwtError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'SdJwtError';
  }
}

export interface VerifyFailure {
  ok: false;
  outcome: Exclude<Outcome, 'VERIFIED'>;
  code: VerificationCode;
}

export const fail = (outcome: VerifyFailure['outcome'], code: VerificationCode): VerifyFailure => ({
  ok: false,
  outcome,
  code,
});
export const rejected = (code: VerificationCode): VerifyFailure => fail('REJECTED', code);
export const unable = (code: VerificationCode): VerifyFailure => fail('UNABLE_TO_VERIFY', code);
