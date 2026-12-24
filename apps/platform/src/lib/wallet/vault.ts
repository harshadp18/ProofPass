/** Encrypted wallet storage (SPEC §9.4) and local receipts (§9.14). Runs only in the browser. */
import { b64uDecode, b64uEncode, randomBytes, utf8Decode, utf8Encode } from "@proofpass/core";
import { ClaimRecord, EvidenceSchema, Iso } from "@proofpass/core";
import { VctIdSchema } from "@proofpass/core/vct";
import { openDB, type IDBPDatabase } from "idb";
import { z } from "zod";

export const KDF_ITERATIONS = 600_000;

const PrivateJwk = z.object({
  kty: z.literal("EC"),
  crv: z.literal("P-256"),
  x: z.string(),
  y: z.string(),
  d: z.string(),
});
const VaultCredential = z.object({
  id: z.uuid(),
  iss: z.string(),
  issuerName: z.string(),
  vct: VctIdSchema,
  sdJwt: z.string(),
  holderPrivateJwk: PrivateJwk,
  claims: ClaimRecord,
  expiresAt: Iso,
  addedAt: Iso,
  source: z.enum(["DIGITAL_OFFER", "DIRECT_OFFER", "PAPER", "DOCUMENT_BRIDGE"]),
  evidence: EvidenceSchema.optional(),
  /** The name on the document is not the one on the other checked documents here (DV-78). */
  nameMatch: z.literal("NOT_MATCHED").optional(),
});
export type VaultCredential = z.infer<typeof VaultCredential>;
/**
 * What the holder confirmed from a picture (DV-75). Not a credential: it has no signature and no key,
 * and no request can use it.
 */
const ScannedCard = z.object({
  id: z.uuid(),
  kind: z.literal("SCANNED_IMAGE"),
  type: z.string().max(80),
  fields: z.array(z.object({ label: z.string().max(40), value: z.string().max(120) })).max(10),
  addedAt: Iso,
});
export type ScannedCard = z.infer<typeof ScannedCard>;
const OpenRequest = z.object({
  requestId: z.string(),
  verifierName: z.string(),
  verifierDomain: z.string(),
  purpose: z.string(),
  expiresAt: Iso,
  openedAt: Iso,
});
export type OpenRequest = z.infer<typeof OpenRequest>;
const VaultPlain = z.preprocess(
  // A v1 vault has no mailboxes and no open requests.
  (v) =>
    typeof v === "object" && v !== null && "v" in v && v.v === 1
      ? { ...v, v: 2, mailboxes: {}, openRequests: [] }
      : v,
  z.object({
    v: z.literal(2),
    mailboxes: z.record(z.string(), z.string()),
    openRequests: z.array(OpenRequest),
    credentials: z.array(VaultCredential),
    /** A vault from before this list has none. */
    scans: z.array(ScannedCard).default([]),
  }),
);
export type VaultPlain = z.infer<typeof VaultPlain>;

const VaultRecord = z.object({
  v: z.literal(1),
  kdf: z.object({
    name: z.literal("PBKDF2"),
    hash: z.literal("SHA-256"),
    iterations: z.number().int().min(1).max(10_000_000),
    salt: z.string(),
  }),
  iv: z.string(),
  ciphertext: z.string(),
  createdAt: Iso,
});
type VaultRecord = z.infer<typeof VaultRecord>;

export const Receipt = z.object({
  id: z.uuid(),
  requestId: z.string(),
  verifierName: z.string(),
  verifierDomain: z.string(),
  purpose: z.string(),
  disclosedClaimNames: z.array(z.string()),
  outcome: z.enum(["VERIFIED", "INCOMPLETE", "REJECTED", "UNABLE_TO_VERIFY", "DECLINED", "EXPIRED"]),
  code: z.string(),
  credentialId: z.string().nullable(),
  createdAt: Iso,
});
export type Receipt = z.infer<typeof Receipt>;

export type VaultErrorCode = "WRONG_PASSPHRASE" | "VAULT_LOCKED" | "IDB_UNAVAILABLE";
export class VaultError extends Error {
  constructor(readonly code: VaultErrorCode) {
    super(code);
    this.name = "VaultError";
  }
}

const DB_NAME = "proofpass-wallet";
const VAULT_KEY = "vault";
/** The name shown in the account menu. It is a local label, not a secret (DV-30). */
const PROFILE_KEY = "profile";
let connection: Promise<IDBPDatabase> | null = null;

async function database(): Promise<IDBPDatabase> {
  connection ??= openDB(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore("meta");
      db.createObjectStore("receipts", { keyPath: "id" });
    },
    // Another tab resets the wallet: let go, or the deletion waits forever.
    blocking: () => void closeDatabase(),
    terminated: () => (connection = null),
  });
  try {
    return await connection;
  } catch {
    connection = null;
    throw new VaultError("IDB_UNAVAILABLE");
  }
}

async function closeDatabase(): Promise<void> {
  const open = connection;
  connection = null;
  (await open?.catch(() => null))?.close();
}

/** Tabs share one vault, so a change must read, edit and write without another tab in between. */
const exclusive = <T>(work: () => Promise<T>): Promise<T> =>
  navigator.locks.request("proofpass-vault", work) as Promise<T>;

async function deriveKey(passphrase: string, kdf: VaultRecord["kdf"]): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    utf8Encode(passphrase) as BufferSource,
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: kdf.iterations,
      salt: b64uDecode(kdf.salt) as BufferSource,
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

const newKdf = (): VaultRecord["kdf"] => ({
  name: "PBKDF2",
  hash: "SHA-256",
  iterations: KDF_ITERATIONS,
  salt: b64uEncode(randomBytes(16)),
});

async function writeVault(
  plain: VaultPlain,
  key: CryptoKey,
  kept: Pick<VaultRecord, "kdf" | "createdAt">,
): Promise<void> {
  const iv = randomBytes(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    utf8Encode(JSON.stringify(plain)) as BufferSource,
  );
  const record: VaultRecord = {
    v: 1,
    kdf: kept.kdf,
    iv: b64uEncode(iv),
    ciphertext: b64uEncode(new Uint8Array(ciphertext)),
    createdAt: kept.createdAt,
  };
  await (await database()).put("meta", record, VAULT_KEY);
}

async function readRecord(): Promise<VaultRecord> {
  const record = VaultRecord.safeParse(await (await database()).get("meta", VAULT_KEY));
  // Missing, or not written by this wallet: AES-GCM cannot open it either.
  if (!record.success) throw new VaultError("WRONG_PASSPHRASE");
  return record.data;
}

async function decrypt(record: VaultRecord, key: CryptoKey): Promise<VaultPlain> {
  try {
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64uDecode(record.iv) as BufferSource },
      key,
      b64uDecode(record.ciphertext) as BufferSource,
    );
    return VaultPlain.parse(JSON.parse(utf8Decode(new Uint8Array(bytes))));
  } catch {
    throw new VaultError("WRONG_PASSPHRASE");
  }
}

export async function vaultExists(): Promise<boolean> {
  return (await (await database()).getKey("meta", VAULT_KEY)) !== undefined;
}

export interface OpenVault {
  vault: VaultPlain;
  key: CryptoKey;
}

export function createVault(
  passphrase: string,
  mailboxes: Record<string, string> = {},
): Promise<OpenVault> {
  return exclusive(async () => {
    if (await vaultExists()) throw new Error("a wallet exists already");
    const kdf = newKdf();
    const key = await deriveKey(passphrase, kdf);
    const vault: VaultPlain = { v: 2, mailboxes, openRequests: [], credentials: [], scans: [] };
    await writeVault(vault, key, { kdf, createdAt: new Date().toISOString() });
    return { vault, key };
  });
}

export function openVault(passphrase: string): Promise<OpenVault> {
  return exclusive(async () => {
    const record = await readRecord();
    const key = await deriveKey(passphrase, record.kdf);
    const vault = await decrypt(record, key);
    if (record.kdf.iterations >= KDF_ITERATIONS) return { vault, key };
    const kdf = newKdf();
    const stronger = await deriveKey(passphrase, kdf);
    await writeVault(vault, stronger, { kdf, createdAt: record.createdAt });
    return { vault, key: stronger };
  });
}

/** Applies a change to the stored vault, not to a copy in memory that another tab may have outrun. */
export function updateVault(
  key: CryptoKey,
  change: (vault: VaultPlain) => VaultPlain,
): Promise<VaultPlain> {
  return exclusive(async () => {
    const record = await readRecord();
    const next = change(await decrypt(record, key));
    await writeVault(next, key, record);
    return next;
  });
}

export async function deleteWallet(): Promise<void> {
  await closeDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(new VaultError("IDB_UNAVAILABLE"));
  });
}

export async function readUsername(): Promise<string | null> {
  const profile: unknown = await (await database()).get("meta", PROFILE_KEY);
  return z.object({ username: z.string() }).safeParse(profile).data?.username ?? null;
}
export async function saveUsername(username: string): Promise<void> {
  await (await database()).put("meta", { username }, PROFILE_KEY);
}

export async function listReceipts(): Promise<Receipt[]> {
  const rows: unknown[] = await (await database()).getAll("receipts");
  return rows
    .flatMap((row) => Receipt.safeParse(row).data ?? [])
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
/** One receipt per request: a second one replaces the first. */
export async function saveReceipt(receipt: Omit<Receipt, "id" | "createdAt">): Promise<void> {
  const known = (await listReceipts()).find((r) => r.requestId === receipt.requestId);
  const row: Receipt = {
    ...receipt,
    id: known?.id ?? crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
  await (await database()).put("receipts", row);
}
export async function deleteReceipt(id: string): Promise<void> {
  await (await database()).delete("receipts", id);
}
export async function clearReceipts(): Promise<void> {
  await (await database()).clear("receipts");
}
