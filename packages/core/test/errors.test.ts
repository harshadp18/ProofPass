import { describe, expect, it } from 'vitest';
import { COMMON_PASSWORDS, ERROR_CODES, ERROR_HTTP_STATUS, ERROR_MESSAGES } from '../src';

describe('error catalogue', () => {
  it('has a non-2xx status and a message for every code', () => {
    for (const code of ERROR_CODES) {
      expect(ERROR_HTTP_STATUS[code]).toBeGreaterThanOrEqual(400);
      expect(ERROR_MESSAGES[code].length).toBeGreaterThan(5);
    }
  });
});

describe('common passwords', () => {
  it('holds the first 1,000 SecLists entries, lower-cased', () => {
    expect(COMMON_PASSWORDS.size).toBeGreaterThanOrEqual(1000);
    expect(COMMON_PASSWORDS.has('password')).toBe(true);
    expect([...COMMON_PASSWORDS].every((p) => p === p.toLowerCase() && p.trim() === p)).toBe(true);
  });
});
