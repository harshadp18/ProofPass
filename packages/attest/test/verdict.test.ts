import { bridgeApi } from '@proofpass/core';
import { describe, expect, it } from 'vitest';
import { VERDICT_BY_REASON } from '../src/index';

describe('verdict table (§5.14.1)', () => {
  it('covers exactly the reasons and verdicts of the API schema', () => {
    expect(Object.keys(VERDICT_BY_REASON).sort()).toEqual(
      [...bridgeApi.AttestReasonSchema.options].sort(),
    );
    expect(new Set(Object.values(VERDICT_BY_REASON))).toEqual(
      new Set(bridgeApi.VerdictSchema.options),
    );
  });
});
