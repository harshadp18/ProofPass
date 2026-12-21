import { describe, expect, it } from 'vitest';
import { checkPassphrase } from '../src/index';

describe('TC-25 passphrase policy (12–128, P-7)', () => {
  it('rejects 11 characters, accepts 12 with three classes', () => {
    expect(checkPassphrase('Abcdef1!xyz')).toEqual({ ok: false, error: 'TOO_SHORT' });
    expect(checkPassphrase('Abcdef1!xyzw')).toEqual({ ok: true });
  });
  it('10 characters (old policy) is now too short', () => {
    expect(checkPassphrase('Abcdef1!xy')).toEqual({ ok: false, error: 'TOO_SHORT' });
  });
  it('accepts a long lower-case sentence (>= 16)', () => {
    expect(checkPassphrase('correct horse battery')).toEqual({ ok: true });
  });
  it('rejects 12–15 chars with fewer than three classes', () => {
    expect(checkPassphrase('abcdefghijkl')).toEqual({ ok: false, error: 'TOO_SIMPLE' });
  });
  it('rejects over 128', () => {
    expect(checkPassphrase('a'.repeat(129))).toEqual({ ok: false, error: 'TOO_LONG' });
    expect(checkPassphrase('a'.repeat(128))).toEqual({ ok: true });
  });
  it('rejects common passwords case-insensitively', () => {
    expect(checkPassphrase('Password12345')).toEqual({ ok: false, error: 'TOO_COMMON' });
  });
});
