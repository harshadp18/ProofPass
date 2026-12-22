/** scrypt password hashing (SPEC §8.1.1). No app imports, so the seed can use it. */
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { COMMON_PASSWORDS } from "@proofpass/core";

const N = 32768;
const R = 8;
const P = 1;
const KEY_LENGTH = 32;
const OPTIONS = { N, r: R, p: P, maxmem: 64 * 1024 * 1024 };

const derive = (password: string, salt: Uint8Array): Promise<Buffer> =>
  new Promise((resolve, reject) =>
    scrypt(password, salt, KEY_LENGTH, OPTIONS, (e, key) => (e ? reject(e) : resolve(key))),
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

/** With `stored` undefined (unknown email) a hash is still computed, so timing says nothing. */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const parts = stored?.split("$") ?? [];
  const known = parts.length === 6 && parts.slice(0, 4).join("$") === `scrypt$${N}$${R}$${P}`;
  const salt = known ? Buffer.from(parts[4]!, "base64") : Buffer.alloc(16);
  const expected = known ? Buffer.from(parts[5]!, "base64") : Buffer.alloc(KEY_LENGTH);
  const actual = await derive(password, salt);
  return actual.length === expected.length && timingSafeEqual(actual, expected) && known;
}

/** Password rules for new accounts; returns a reason, or null when the password is fine. */
export function passwordProblem(email: string, password: string): string | null {
  if (password.length < 12 || password.length > 128) return "must be 12 to 128 characters";
  const lower = password.toLowerCase();
  if (lower === email.split("@")[0]!.toLowerCase()) return "must not equal the email name";
  if (COMMON_PASSWORDS.has(lower)) return "is too common";
  return null;
}
