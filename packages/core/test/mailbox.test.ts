import { describe, expect, it } from 'vitest';
import { B64u43, demoStudentEmail, deriveMailboxSecret, mailboxHash } from '../src';

const PASSWORD = 'correct horse orbit lantern';
const EMAIL = 'student001@demo.proofpass';

describe('mailbox secret', () => {
  it('is stable, and does not depend on the case of the email', async () => {
    const secret = await deriveMailboxSecret(PASSWORD, 'https://a.example', EMAIL);
    expect(B64u43.safeParse(secret).success).toBe(true);
    expect(
      await deriveMailboxSecret(PASSWORD, 'https://a.example', ` ${EMAIL.toUpperCase()}`),
    ).toBe(secret);
    expect(await mailboxHash(secret)).not.toBe(secret);
  });

  it('differs per origin, email and password', async () => {
    const all = await Promise.all([
      deriveMailboxSecret(PASSWORD, 'https://a.example', EMAIL),
      deriveMailboxSecret(PASSWORD, 'https://b.example', EMAIL),
      deriveMailboxSecret(PASSWORD, 'https://a.example', demoStudentEmail('DEMO-002')),
      deriveMailboxSecret(`${PASSWORD}s`, 'https://a.example', EMAIL),
    ]);
    expect(new Set(all).size).toBe(4);
  });
});
