/** The decision (SPEC §9.29.4 step 6). There is no default-allow path. */
import type { ExtSite } from '@proofpass/core/ext/sites';
import { messageForCode } from '@proofpass/core/outcome';
import { verifyReceipt, type ReceiptExpectation } from '@proofpass/core/receipt';
import { CLAIM_LABELS } from '@proofpass/core/vct';

export const FAILED = "Couldn't complete the check. Nothing was changed.";

export type Decision = { clear: true } | { clear: false; text: string };
export const deny = (text: string): Decision => ({ clear: false, text });

/** Clears only for a valid receipt with outcome VERIFIED and the claim exactly `true`. */
export async function decide(
  receipt: string | null,
  claim: ExtSite['claim'],
  expected: ReceiptExpectation,
): Promise<Decision> {
  if (!receipt) return deny(FAILED);
  let payload;
  try {
    payload = await verifyReceipt(receipt, expected);
  } catch {
    return deny(FAILED);
  }
  if (payload.outcome === 'VERIFIED') {
    const value = payload.disclosedClaims[claim];
    if (value === true) return { clear: true };
    if (value === false)
      return deny(`Your credential says ${CLAIM_LABELS[claim]}: No. The gate was left closed.`);
    return deny(FAILED);
  }
  if (payload.code === 'HOLDER_DECLINED') return deny('You declined. Nothing was shared.');
  return deny(messageForCode(payload.code));
}
