/**
 * Keys, encryption and merging of a synced wallet (DV-80, docs/WALLET_SYNC_PLAN.md section 8). Native
 * WebCrypto only. The constants, labels and authenticated data are the format: changing one makes
 * every stored vault unreadable.
 */
import { b64uDecode, b64uEncode, randomBytes, utf8Decode, utf8Encode } from "@proofpass/core/encoding";
import { normalUsername } from "@proofpass/core/username";
import type { VaultPlain } from "./vault";

type Json = Record<string, unknown>;
export interface Box {
  iv: string;
  ct: string;
}
export interface KeyMeta {
  suite: number;
  vaultId: string;
  keyEpoch: number;
}
export interface VaultMeta {
  vaultId: string;
  version: number;
}
/** A copy from one place is never accepted as the other. */
export type Place = "server" | "local";

/** Fixed parameter sets. The server may name a suite, but can never send its own numbers. */
const SUITES: Record<number, { iterations: number }> = { 1: { iterations: 1_000_000 } };
export const SUITE = 1;

const bytes = (s: string) => utf8Encode(s) as BufferSource;
const unb64 = (s: string) => b64uDecode(s) as BufferSource;

/** The passphrase is used as typed, in one Unicode form, because two keyboards may send two. */
export async function deriveKeys(rawUsername: string, passphrase: string, salt: string, suite: number) {
  const params = Object.hasOwn(SUITES, suite) ? SUITES[suite] : undefined;
  const username = normalUsername(rawUsername);
  if (!username) throw new Error("BAD_USERNAME");
  if (!params || b64uDecode(salt).length !== 16) throw new Error("UNSUPPORTED_VAULT");
  const mixed = await crypto.subtle.digest("SHA-256", bytes(`proofpass/salt/v1|${username}|${salt}`));
  const pass = await crypto.subtle.importKey("raw", bytes(passphrase.normalize("NFC")), "PBKDF2", false, [
    "deriveBits",
  ]);
  const master = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: mixed, iterations: params.iterations },
    pass,
    256,
  );
  const hkdf = await crypto.subtle.importKey("raw", master, "HKDF", false, ["deriveBits", "deriveKey"]);
  new Uint8Array(master).fill(0);
  const from = (label: string) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: new Uint8Array(32),
    info: bytes(label),
  });
  return {
    /** Sent to the server. */
    authKey: b64uEncode(new Uint8Array(await crypto.subtle.deriveBits(from("proofpass/auth/v1"), hkdf, 256))),
    /** Never leaves the browser. */
    wrapKey: await crypto.subtle.deriveKey(
      from("proofpass/wrap/v1"),
      hkdf,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    ),
  };
}

const keyAad = (m: KeyMeta) => bytes(`proofpass/key/v1|${m.suite}|${m.vaultId}|${m.keyEpoch}`);
const vaultAad = (m: VaultMeta, place: Place) =>
  bytes(`proofpass/vault/v1|${place}|${m.vaultId}|${m.version}`);

async function encrypt(plain: Uint8Array, key: CryptoKey, additionalData: BufferSource): Promise<Box> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData },
    key,
    plain as BufferSource,
  );
  return { iv: b64uEncode(iv), ct: b64uEncode(new Uint8Array(ct)) };
}
const decrypt = (box: Box, key: CryptoKey, additionalData: BufferSource): Promise<ArrayBuffer> =>
  crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv), additionalData }, key, unb64(box.ct));

export const wrapVaultKey = (rawKey: Uint8Array, wrapKey: CryptoKey, meta: KeyMeta): Promise<Box> =>
  encrypt(rawKey, wrapKey, keyAad(meta));

/** `raw` is only for the half that survives a reload. Whoever takes it overwrites it. */
export interface RawKey {
  key: CryptoKey;
  raw: Uint8Array;
}
/** The key that is used can't be exported. */
export const importRaw = async (raw: Uint8Array): Promise<RawKey> => ({
  key: await crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]),
  raw,
});
export const unwrapRaw = async (box: Box, wrapKey: CryptoKey, meta: KeyMeta): Promise<RawKey> =>
  importRaw(new Uint8Array(await decrypt(box, wrapKey, keyAad(meta))));
export async function unwrapVaultKey(box: Box, wrapKey: CryptoKey, meta: KeyMeta): Promise<CryptoKey> {
  const { key, raw } = await unwrapRaw(box, wrapKey, meta);
  raw.fill(0);
  return key;
}

const reloadAad = (accountId: string) => bytes(`proofpass/reload/v1|${accountId}`);
async function reloadKey(secret: string): Promise<CryptoKey> {
  if (b64uDecode(secret).length !== 32) throw new Error("BAD_SECRET");
  const hkdf = await crypto.subtle.importKey("raw", unb64(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: bytes("proofpass/reload/v1") },
    hkdf,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
/** The key of an open wallet for the next load of the same tab (DV-81). */
export const sealForReload = async (raw: Uint8Array, secret: string, accountId: string): Promise<Box> =>
  encrypt(raw, await reloadKey(secret), reloadAad(accountId));
export async function openAfterReload(box: Box, secret: string, accountId: string): Promise<CryptoKey> {
  const { key, raw } = await importRaw(
    new Uint8Array(await decrypt(box, await reloadKey(secret), reloadAad(accountId))),
  );
  raw.fill(0);
  return key;
}

/** A new passphrase wraps the same vault key again, so the vault itself does not change. */
export async function rewrapVaultKey(
  box: Box,
  from: { wrapKey: CryptoKey; meta: KeyMeta },
  to: { wrapKey: CryptoKey; meta: KeyMeta },
): Promise<Box> {
  const raw = new Uint8Array(await decrypt(box, from.wrapKey, keyAad(from.meta)));
  try {
    return await wrapVaultKey(raw, to.wrapKey, to.meta);
  } finally {
    raw.fill(0);
  }
}

/** Padding hides the exact number of credentials. */
const BLOCK = 4096;

export function seal(
  plain: VaultPlain,
  vaultKey: CryptoKey,
  meta: VaultMeta,
  place: Place = "server",
): Promise<Box> {
  const body = utf8Encode(JSON.stringify(plain));
  const out = new Uint8Array(Math.ceil((body.length + 4) / BLOCK) * BLOCK);
  new DataView(out.buffer).setUint32(0, body.length);
  out.set(body, 4);
  return encrypt(out, vaultKey, vaultAad(meta, place));
}

/** The caller checks the shape of the result. */
export async function open(
  box: Box,
  vaultKey: CryptoKey,
  meta: VaultMeta,
  place: Place = "server",
): Promise<unknown> {
  const out = new Uint8Array(await decrypt(box, vaultKey, vaultAad(meta, place)));
  return JSON.parse(utf8Decode(out.subarray(4, 4 + new DataView(out.buffer).getUint32(0))));
}

export const emptyVault = (): VaultPlain => ({
  v: 3,
  removed: {},
  mailboxes: {},
  credentials: [],
  scans: [],
  openRequests: [],
  receipts: [],
});

const sorted = <T>(o: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));

/** Merges two states of a wallet. The order does not matter, and repeating it changes nothing. */
export function merge(a: VaultPlain, b: VaultPlain): VaultPlain {
  const removed = { ...a.removed, ...b.removed };
  const smaller = <T>(x: T, y: T): T => (JSON.stringify(x) <= JSON.stringify(y) ? x : y);
  function join<T extends Json>(
    one: T[],
    two: T[],
    idOf: (item: T) => string,
    timeOf: (item: T) => string,
  ): T[] {
    const byId = new Map<string, T>();
    for (const item of [...one, ...two]) {
      const id = idOf(item);
      const old = byId.get(id);
      if (!Object.hasOwn(removed, id)) byId.set(id, old ? smaller(old, item) : item);
    }
    // Newest first.
    return [...byId.values()].sort((x, y) =>
      timeOf(x) === timeOf(y) ? (idOf(x) < idOf(y) ? -1 : 1) : timeOf(x) < timeOf(y) ? 1 : -1,
    );
  }
  const mailboxes = { ...a.mailboxes };
  for (const [origin, secret] of Object.entries(b.mailboxes))
    if (!Object.hasOwn(mailboxes, origin) || secret < mailboxes[origin]!) mailboxes[origin] = secret;
  return {
    v: 3,
    removed: sorted(removed),
    mailboxes: sorted(mailboxes),
    credentials: join(a.credentials, b.credentials, (c) => c.id, (c) => c.addedAt),
    scans: join(a.scans, b.scans, (s) => s.id, (s) => s.addedAt),
    openRequests: join(a.openRequests, b.openRequests, (r) => r.requestId, (r) => r.openedAt),
    receipts: join(a.receipts, b.receipts, (r) => r.id, (r) => r.createdAt),
  };
}

/** Do both hold the same, in whatever order? */
export const sameVault = (a: VaultPlain, b: VaultPlain): boolean =>
  JSON.stringify(merge(a, a)) === JSON.stringify(merge(b, b));
