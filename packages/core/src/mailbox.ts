/** Mailboxes of the demo wallet accounts (F-24, DV-52). */
import { b64uEncode, utf8Encode } from './encoding';

const ITERATIONS = 600_000;

/**
 * The secret with which a wallet account opens its mailbox at one origin. It is derived in the
 * wallet, so the password never leaves it, and it differs for every origin, so the platform and an
 * issuer cannot use each other's. A server stores only `mailboxHash(secret)`.
 */
export async function deriveMailboxSecret(
  password: string,
  origin: string,
  email: string,
): Promise<string> {
  const base = await globalThis.crypto.subtle.importKey(
    'raw',
    utf8Encode(password) as BufferSource,
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const salt = utf8Encode(`proofpass-mailbox|${origin}|${email.trim().toLowerCase()}`);
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: ITERATIONS, salt: salt as BufferSource },
    base,
    256,
  );
  return b64uEncode(new Uint8Array(bits));
}

/** Wallet accounts of the seeded demo students: `DEMO-001` is `student001@demo.proofpass`. */
export const DEMO_STUDENT_REFS = ['DEMO-001', 'DEMO-002', 'DEMO-003', 'DEMO-004', 'DEMO-005'];
export const demoStudentEmail = (memberRef: string): string =>
  `student${memberRef.replace('DEMO-', '')}@demo.proofpass`;
