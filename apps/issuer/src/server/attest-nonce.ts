/**
 * Stateless nonce of the bridge (SPEC §9.26): 4-byte time ‖ 12 random bytes ‖ first 16 bytes of
 * HMAC-SHA256(BRIDGE_NONCE_SECRET, time ‖ random). Nothing is stored.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/env";

const VALID_SECONDS = 300;

const mac = (head: Buffer) =>
  createHmac("sha256", Buffer.from(env().BRIDGE_NONCE_SECRET!, "base64"))
    .update(head)
    .digest()
    .subarray(0, 16);

const seconds = () => Math.floor(Date.now() / 1000);

export function createAttestNonce(): { cNonce: string; expiresAt: string } {
  const now = seconds();
  const head = Buffer.concat([Buffer.alloc(4), randomBytes(12)]);
  head.writeUInt32BE(now, 0);
  return {
    cNonce: Buffer.concat([head, mac(head)]).toString("base64url"),
    expiresAt: new Date((now + VALID_SECONDS) * 1000).toISOString(),
  };
}

/** True for a nonce this bridge made in the last 300 seconds. */
export function isFreshAttestNonce(nonce: string): boolean {
  if (!/^[A-Za-z0-9_-]{43}$/.test(nonce)) return false;
  const bytes = Buffer.from(nonce, "base64url");
  const head = bytes.subarray(0, 16);
  if (!timingSafeEqual(bytes.subarray(16), mac(head))) return false;
  const age = seconds() - head.readUInt32BE(0);
  return age >= 0 && age < VALID_SECONDS;
}
