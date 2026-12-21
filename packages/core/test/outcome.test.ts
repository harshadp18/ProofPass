import { describe, expect, it } from 'vitest';
import { OUTCOME_MESSAGES, VERIFICATION_CODES, messageForCode, outcomeForCode } from '../src/index';

describe('outcome catalogue', () => {
  it('every code has a message and an outcome', () => {
    for (const c of VERIFICATION_CODES) {
      expect(OUTCOME_MESSAGES[c].message.length).toBeGreaterThan(0);
      expect(outcomeForCode(c)).toBeTruthy();
    }
  });
  it('maps groups per §8.3', () => {
    expect(outcomeForCode('OK')).toBe('VERIFIED');
    expect(outcomeForCode('REQUIRED_CLAIM_MISSING')).toBe('INCOMPLETE');
    expect(outcomeForCode('HOLDER_DECLINED')).toBe('INCOMPLETE');
    expect(outcomeForCode('STATUS_STALE')).toBe('UNABLE_TO_VERIFY');
    expect(outcomeForCode('CHAIN_UNAVAILABLE')).toBe('UNABLE_TO_VERIFY');
    expect(outcomeForCode('CREDENTIAL_REVOKED')).toBe('REJECTED');
    expect(OUTCOME_MESSAGES.STATUS_UNAVAILABLE.tone).toBe('grey');
    expect(OUTCOME_MESSAGES.CREDENTIAL_EXPIRED.tone).toBe('amber');
    expect(messageForCode('BAD_ISSUER_SIGNATURE')).toBe('The proof is invalid.');
    expect(messageForCode('NONCE_MISMATCH')).toBe('This proof was not created for this request.');
  });
});
