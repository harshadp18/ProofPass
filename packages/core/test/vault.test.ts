/** TC-32: one form of a username, and the shape of what the vault routes accept (DV-80). */
import { describe, expect, it } from 'vitest';
import { normalUsername, randomB64u, vaultApi } from '../src';

describe('TC-32 normalUsername', () => {
  it.each([
    ['harshad.p', 'harshad.p'],
    ['Harshad.P', 'harshad.p'],
    ['  @Harshad.P ', 'harshad.p'],
    ['ｈａｒｓｈａｄ', 'harshad'],
    ['a-1', 'a-1'],
    ['a'.repeat(32), 'a'.repeat(32)],
  ])('%j becomes %j', (raw, name) => {
    expect(normalUsername(raw)).toBe(name);
    expect(normalUsername(name)).toBe(name);
  });
  it.each([
    '',
    'ab',
    'a'.repeat(33),
    '.alex',
    'alex-',
    'al ex',
    '@@alex',
    '@ alex',
    'аlex', // Cyrillic а
    'josé',
    'alex\n1',
    'student001@demo.proofpass',
  ])('refuses %j', (raw) => expect(normalUsername(raw)).toBeNull());
});

describe('TC-32 vault schemas', () => {
  const box = { iv: randomB64u(12), ct: randomB64u(4112) };
  const signup = {
    username: 'alex',
    suite: 1,
    salt: randomB64u(16),
    authKey: randomB64u(32),
    vaultId: crypto.randomUUID(),
    keyEpoch: 1,
    wrapped: { iv: randomB64u(12), ct: randomB64u(48) },
    box,
  };
  const ok = (v: unknown) => vaultApi.VaultSignupRequest.safeParse(v).success;

  it('takes a complete sign-up', () => expect(ok(signup)).toBe(true));
  it.each([
    ['a name that is not normal', { username: 'Alex' }],
    ['a wallet email', { username: 'student001@demo.proofpass' }],
    ['another suite', { suite: 2 }],
    ['a short salt', { salt: randomB64u(15) }],
    ['a second epoch', { keyEpoch: 2 }],
    ['an own number of rounds', { iterations: 1 }],
    ['a short key', { wrapped: { iv: randomB64u(12), ct: randomB64u(47) } }],
    ['padding', { box: { ...box, ct: `${box.ct}==` } }],
  ])('refuses %s', (_name, change) => expect(ok({ ...signup, ...change })).toBe(false));

  it('takes 2 MiB of ciphertext and not one byte more', () => {
    const fits = (bytes: number) =>
      vaultApi.VaultPutRequest.safeParse({
        baseVersion: 1,
        box: { iv: box.iv, ct: 'A'.repeat(Math.ceil((bytes * 4) / 3)) },
      }).success;
    expect(fits(2 * 1024 * 1024)).toBe(true);
    expect(fits(2 * 1024 * 1024 + 1)).toBe(false);
  });
});
