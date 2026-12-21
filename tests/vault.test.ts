import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluatePassphrase } from "../apps/platform/src/lib/passphrase.ts";
import {
  createEmptyVaultPlain,
  decryptVaultRecord,
  encryptVaultPlain,
  migrateVaultPlain,
} from "../apps/platform/src/lib/vault.ts";

describe("vault crypto & migration", () => {
  it("encrypts and decrypts VaultPlain v2 with fresh 12-byte IVs on every save", async () => {
    const plain = createEmptyVaultPlain();
    plain.credentials.push({
      id: "cred-1",
      type: "StudentEnrolment",
      title: "Student enrolment",
      issuerName: "Demo College of Engineering",
      issuerOrigin: "demo-college.example",
      issuerKind: "COLLEGE",
      kid: "dce-2026-01",
      statusIndex: 1,
      issuedAt: "2026-12-01T00:00:00.000Z",
      expiresAt: "2027-06-01T00:00:00.000Z",
      addedAt: "2026-12-01T00:00:00.000Z",
      source: "DIGITAL",
      holderRef: "DCE25-001",
      claims: { currentStudent: true, ageOver18: true },
      sdJwtDigest: "sha256:abc",
    });

    // Use smaller iteration count in unit test for speed while testing exact AES-256-GCM + PBKDF2 flow
    const r1 = await encryptVaultPlain(plain, "correct horse orbit lantern", 10_000);
    const r2 = await encryptVaultPlain(plain, "correct horse orbit lantern", 10_000);

    assert.notEqual(r1.iv, r2.iv, "Each save must generate a fresh random IV");
    assert.notEqual(r1.ciphertext, r2.ciphertext);

    const dec = await decryptVaultRecord(r1, "correct horse orbit lantern");
    assert.equal(dec.upgraded, false);
    assert.equal(dec.plain.v, 2);
    assert.equal(dec.plain.credentials.length, 1);
    assert.equal(dec.plain.credentials[0]?.title, "Student enrolment");

    await assert.rejects(() => decryptVaultRecord(r1, "wrong-passphrase-123"));
  });

  it("auto-upgrades VaultPlain v1 to v2", () => {
    const v1 = { v: 1, credentials: [] };
    const upgraded = migrateVaultPlain(v1);
    assert.equal(upgraded.v, 2);
    assert.deepEqual(upgraded.mailboxes, {});
    assert.deepEqual(upgraded.openRequests, []);
    assert.deepEqual(upgraded.credentials, []);
  });

  it("enforces 12–128 char passphrase policy", () => {
    assert.equal(evaluatePassphrase("short").valid, false);
    assert.equal(evaluatePassphrase("a".repeat(12)).valid, false);
    assert.equal(evaluatePassphrase("password1234").valid, false);
    assert.equal(evaluatePassphrase("Abcdef123456!").valid, true);
    assert.equal(evaluatePassphrase("correct horse orbit lantern").valid, true);
    assert.equal(evaluatePassphrase("x".repeat(129)).valid, false);
  });
});
