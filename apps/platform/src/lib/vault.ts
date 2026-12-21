import { openDB } from "idb";
import type { IDBPDatabase } from "idb";
import {
  ReceiptSchema,
  VaultPlainV1Schema,
  VaultPlainV2Schema,
} from "./types.ts";
import type { Receipt, VaultPlain } from "./types.ts";

const DB_NAME = "proofpass-wallet";
const DB_VERSION = 1;
const META_STORE = "meta";
const RECEIPTS_STORE = "receipts";
const VAULT_RECORD_KEY = "vault";
const PROFILE_RECORD_KEY = "profile";

export const PBKDF2_ITERATIONS = 600_000;

export interface EncryptedVaultRecord {
  v: 1;
  salt: string;
  iv: string;
  ciphertext: string;
  iterations: number;
  updatedAt: string;
}

/**
 * Explicit non-encrypted dev preview record used ONLY when running in mock dev mode
 * on an insecure HTTP LAN origin (e.g. http://192.168.x.x:3010) where mobile Safari/Chrome
 * disable crypto.subtle. Never created in production or on HTTPS / localhost.
 */
export interface DevInsecureHttpVaultRecord {
  v: 0;
  demoInsecureHttp: true;
  passphraseVerifier: string;
  plain: VaultPlain;
  updatedAt: string;
}

type StoredVaultRecord = EncryptedVaultRecord | DevInsecureHttpVaultRecord;

export function hasWebCryptoSubtle(): boolean {
  return typeof globalThis.crypto !== "undefined" && Boolean(globalThis.crypto.subtle);
}

function isDevMockMode(): boolean {
  return (
    process.env.NEXT_PUBLIC_API_MOCK === "true" &&
    process.env.NODE_ENV !== "production"
  );
}

/**
 * Non-cryptographic fingerprint used strictly to check demo passphrase match
 * in insecure-HTTP dev preview mode when crypto.subtle is unavailable.
 */
function devPassphraseTag(passphrase: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < passphrase.length; i += 1) {
    const ch = passphrase.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return `${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  if (typeof Buffer !== "undefined") {
    const buf = Buffer.from(b64, "base64");
    const out = new ArrayBuffer(buf.byteLength);
    new Uint8Array(out).set(buf);
    return new Uint8Array(out);
  }
  const binary = atob(b64);
  const out = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(out);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function createEmptyVaultPlain(): VaultPlain {
  return {
    v: 2,
    mailboxes: {},
    openRequests: [],
    credentials: [],
  };
}

/**
 * Normalizes VaultPlain v1 → v2 automatically on unlock.
 */
export function migrateVaultPlain(raw: unknown): VaultPlain {
  const v2 = VaultPlainV2Schema.safeParse(raw);
  if (v2.success) return v2.data;

  const v1 = VaultPlainV1Schema.safeParse(raw);
  if (v1.success) {
    return {
      v: 2,
      mailboxes: {},
      openRequests: [],
      credentials: v1.data.credentials,
    };
  }

  throw new Error("Vault data format is unrecognized.");
}

export async function encryptVaultPlain(
  plain: VaultPlain,
  passphrase: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<EncryptedVaultRecord> {
  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  crypto.getRandomValues(salt);

  const ivBuf = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuf);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt, iterations);
  const encoded = new TextEncoder().encode(JSON.stringify(plain));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);

  return {
    v: 1,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipher)),
    iterations,
    updatedAt: new Date().toISOString(),
  };
}

export async function decryptVaultRecord(
  record: EncryptedVaultRecord,
  passphrase: string,
): Promise<{ plain: VaultPlain; upgraded: boolean }> {
  const salt = base64ToBytes(record.salt);
  const iv = base64ToBytes(record.iv);
  const ciphertext = base64ToBytes(record.ciphertext);

  const key = await deriveAesKey(passphrase, salt, record.iterations);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext,
  );
  const parsed: unknown = JSON.parse(new TextDecoder().decode(decrypted));
  const wasV1 =
    typeof parsed === "object" &&
    parsed !== null &&
    "v" in parsed &&
    (parsed as { v: unknown }).v === 1;

  return {
    plain: migrateVaultPlain(parsed),
    upgraded: wasV1,
  };
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE);
        }
        if (!db.objectStoreNames.contains(RECEIPTS_STORE)) {
          db.createObjectStore(RECEIPTS_STORE, { keyPath: "id" });
        }
      },
    });
  }
  return dbPromise;
}

export async function hasVault(): Promise<boolean> {
  if (typeof indexedDB === "undefined") return false;
  const db = await getDb();
  const record = (await db.get(META_STORE, VAULT_RECORD_KEY)) as EncryptedVaultRecord | undefined;
  return Boolean(record);
}

export async function createVault(
  passphrase: string,
  initialPlain: VaultPlain = createEmptyVaultPlain(),
): Promise<VaultPlain> {
  const db = await getDb();
  if (!hasWebCryptoSubtle()) {
    if (!isDevMockMode()) {
      throw new Error(
        "This browser blocked WebCrypto on an insecure HTTP connection. Open ProofPass over HTTPS or localhost.",
      );
    }
    const devRecord: DevInsecureHttpVaultRecord = {
      v: 0,
      demoInsecureHttp: true,
      passphraseVerifier: devPassphraseTag(passphrase),
      plain: initialPlain,
      updatedAt: new Date().toISOString(),
    };
    await db.put(META_STORE, devRecord, VAULT_RECORD_KEY);
    return initialPlain;
  }

  const record = await encryptVaultPlain(initialPlain, passphrase);
  await db.put(META_STORE, record, VAULT_RECORD_KEY);
  return initialPlain;
}

export async function saveVault(plain: VaultPlain, passphrase: string): Promise<void> {
  const db = await getDb();
  if (!hasWebCryptoSubtle()) {
    if (!isDevMockMode()) {
      throw new Error(
        "This browser blocked WebCrypto on an insecure HTTP connection. Open ProofPass over HTTPS or localhost.",
      );
    }
    const devRecord: DevInsecureHttpVaultRecord = {
      v: 0,
      demoInsecureHttp: true,
      passphraseVerifier: devPassphraseTag(passphrase),
      plain,
      updatedAt: new Date().toISOString(),
    };
    await db.put(META_STORE, devRecord, VAULT_RECORD_KEY);
    return;
  }
  // Fresh 12-byte IV generated on every save inside encryptVaultPlain
  const record = await encryptVaultPlain(plain, passphrase);
  await db.put(META_STORE, record, VAULT_RECORD_KEY);
}

export async function unlockVault(passphrase: string): Promise<VaultPlain> {
  const db = await getDb();
  const record = (await db.get(META_STORE, VAULT_RECORD_KEY)) as StoredVaultRecord | undefined;
  if (!record) {
    throw new Error("No wallet found on this device.");
  }
  if (record.v === 0) {
    if (!isDevMockMode()) {
      throw new Error("Demo HTTP vault records are not allowed in production.");
    }
    if (record.passphraseVerifier !== devPassphraseTag(passphrase)) {
      throw new Error("Incorrect passphrase.");
    }
    return migrateVaultPlain(record.plain);
  }
  if (!hasWebCryptoSubtle()) {
    throw new Error(
      "This vault is AES-256-GCM encrypted and requires HTTPS or localhost to unlock.",
    );
  }
  const { plain, upgraded } = await decryptVaultRecord(record, passphrase);
  if (upgraded) {
    await saveVault(plain, passphrase);
  }
  return plain;
}

export async function resetVault(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await getDb();
  await db.clear(META_STORE);
  await db.clear(RECEIPTS_STORE);
}

export async function saveProfileUsername(username: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await getDb();
  await db.put(META_STORE, { username: username.trim() }, PROFILE_RECORD_KEY);
}

export async function readProfileUsername(): Promise<string | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await getDb();
  const profile = (await db.get(META_STORE, PROFILE_RECORD_KEY)) as
    | { username?: string }
    | undefined;
  return profile?.username?.trim() || null;
}

export async function listReceipts(): Promise<Receipt[]> {
  if (typeof indexedDB === "undefined") return [];
  const db = await getDb();
  const all = (await db.getAll(RECEIPTS_STORE)) as unknown[];
  const valid: Receipt[] = [];
  for (const item of all) {
    const parsed = ReceiptSchema.safeParse(item);
    if (parsed.success) valid.push(parsed.data);
  }
  return valid.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

export async function saveReceipt(receipt: Receipt): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await getDb();
  await db.put(RECEIPTS_STORE, receipt);
}

export async function deleteReceipt(id: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await getDb();
  await db.delete(RECEIPTS_STORE, id);
}

export async function clearAllReceipts(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await getDb();
  await db.clear(RECEIPTS_STORE);
}
