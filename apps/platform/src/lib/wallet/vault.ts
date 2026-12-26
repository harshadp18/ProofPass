/**
 * The encrypted wallets on this device (SPEC §9.4, DV-80): one record for each account. A wallet with
 * a username may be a copy of a synced vault; one with a wallet email never is. Browser only.
 */
import { b64uDecode, b64uEncode, randomBytes, utf8Decode, utf8Encode } from "@proofpass/core";
import { ClaimRecord, EvidenceSchema, Iso } from "@proofpass/core";
import { VaultSuite, WrappedKey, type VaultResponse } from "@proofpass/core/api/vault";
import { VctIdSchema } from "@proofpass/core/vct";
import { openDB, type IDBPDatabase } from "idb";
import { z } from "zod";
import { AUTO_LOCK_IDLE_MS } from "@/lib/store-constants";
import type { TabSecret } from "./reload";
import * as core from "./vault-core";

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

/** The only format that is accepted from the server. */
const VaultPlain = z.object({
  v: z.literal(3),
  /** Ids of removed items, and nothing else about them, so that no other device brings one back. */
  removed: z.record(z.string(), z.literal(true)),
  mailboxes: z.record(z.string(), z.string()),
  openRequests: z.array(OpenRequest),
  credentials: z.array(VaultCredential),
  scans: z.array(ScannedCard),
  receipts: z.array(Receipt),
});
export type VaultPlain = z.infer<typeof VaultPlain>;
/** Wallets of this device may be older: v1 has only credentials, v2 no receipts and maybe no scans. */
const LocalPlain = z.preprocess(
  (v) =>
    typeof v === "object" && v !== null && "v" in v && (v.v === 1 || v.v === 2)
      ? { ...core.emptyVault(), ...v, v: 3 }
      : v,
  VaultPlain,
);

/** Not synced: a wallet email, or a username from before sync. Never accepted from the server. */
const LocalRecord = z.object({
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
type LocalRecord = z.infer<typeof LocalRecord>;
/** This device's copy of a synced vault. */
const SyncedRecord = z.object({
  v: z.literal(2),
  vaultId: z.uuid(),
  suite: VaultSuite,
  salt: z.string(),
  keyEpoch: z.number().int().min(1),
  wrapped: WrappedKey,
  /** The newest version of the server that is part of `box`. */
  seen: z.number().int().min(1),
  /** Counts the changes made here, to notice one that was made during an upload. */
  rev: z.number().int().min(0),
  /** Holds something that the server does not have yet. */
  dirty: z.boolean(),
  box: z.object({ iv: z.string(), ct: z.string() }),
});
type SyncedRecord = z.infer<typeof SyncedRecord>;
const WalletRecord = z.union([LocalRecord, SyncedRecord]);
type WalletRecord = z.infer<typeof WalletRecord>;

export type VaultErrorCode =
  | "WRONG_PASSPHRASE"
  | "VAULT_LOCKED"
  | "IDB_UNAVAILABLE"
  /** This browser has no wallet of that name. */
  | "NO_WALLET"
  /** This browser has another wallet under that name. */
  | "OTHER_WALLET"
  /** The passphrase is right, but the data can't be decrypted. */
  | "UNREADABLE"
  /** The server showed an older copy than this device has seen. */
  | "ROLLED_BACK";
export class VaultError extends Error {
  constructor(readonly code: VaultErrorCode) {
    super(code);
    this.name = "VaultError";
  }
}

const DB_NAME = "proofpass-wallet";
/** Entries of the store `meta`. */
const ACTIVE = "active";
/** Whose receipts the plain store `receipts` still holds, until that wallet is opened. */
const RECEIPTS_OF = "receiptsOf";
/** The encrypted halves that let open tabs survive a reload (DV-81). */
const RELOAD = "reload";
/** The only wallet of a browser before DV-80, and its username (DV-30). */
const OLD_VAULT = "vault";
const OLD_PROFILE = "profile";
let connection: Promise<IDBPDatabase> | null = null;

async function database(): Promise<IDBPDatabase> {
  connection ??= openDB(DB_NAME, 2, {
    upgrade(db, from) {
      if (from < 1) {
        db.createObjectStore("meta");
        db.createObjectStore("receipts", { keyPath: "id" });
      }
      if (from < 2) db.createObjectStore("wallets");
    },
    // The database is being deleted or upgraded: let go, or that waits forever.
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

/** Tabs share the wallets, so a change must read, edit and write without another tab in between. */
const onDisk = <T>(work: (db: IDBPDatabase) => Promise<T>): Promise<T> =>
  navigator.locks.request("proofpass-vault", async () => {
    const db = await database();
    await adoptOldWallet(db);
    return work(db);
  }) as Promise<T>;

/** The form of a name that decides which account it is: like `normalUsername`, but for emails too. */
const accountName = (raw: string): string =>
  raw.normalize("NFKC").trim().replace(/^@/, "").toLowerCase();
export const sameAccount = (a: string, b: string): boolean => accountName(a) === accountName(b);
/** Wallets are stored under a hash, so the browser does not list who used it. */
async function accountId(name: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    utf8Encode(`proofpass/account/v1|${accountName(name)}`) as BufferSource,
  );
  return b64uEncode(new Uint8Array(digest));
}

/** The old entry goes only after the new one was read back and is equal. */
async function moveOldWallet(db: IDBPDatabase, old: unknown, username: string): Promise<boolean> {
  const id = await accountId(username);
  if ((await db.getKey("wallets", id)) === undefined) await db.put("wallets", old, id);
  if (JSON.stringify(await db.get("wallets", id)) !== JSON.stringify(old)) return false;
  const tx = db.transaction("meta", "readwrite");
  await Promise.all([
    tx.store.put({ id, username }, ACTIVE),
    tx.store.put(id, RECEIPTS_OF),
    tx.store.delete(OLD_VAULT),
    tx.store.delete(OLD_PROFILE),
    tx.done,
  ]);
  return true;
}
/** A wallet without a stored name stays where it is until someone opens it with one. */
async function adoptOldWallet(db: IDBPDatabase): Promise<void> {
  const old: unknown = await db.get("meta", OLD_VAULT);
  if (old === undefined) return;
  const profile = z.object({ username: z.string().min(1) }).safeParse(await db.get("meta", OLD_PROFILE));
  if (profile.success) await moveOldWallet(db, old, profile.data.username);
}

async function deriveKey(passphrase: string, kdf: LocalRecord["kdf"]): Promise<core.RawKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    utf8Encode(passphrase) as BufferSource,
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const salt = b64uDecode(kdf.salt) as BufferSource;
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", iterations: kdf.iterations, salt },
    base,
    256,
  );
  return core.importRaw(new Uint8Array(bits));
}

const newKdf = (): LocalRecord["kdf"] => ({
  name: "PBKDF2",
  hash: "SHA-256",
  iterations: KDF_ITERATIONS,
  salt: b64uEncode(randomBytes(16)),
});

/** Throws whatever the decryption throws. */
async function openBox(record: WalletRecord, key: CryptoKey): Promise<VaultPlain> {
  if (record.v === 2)
    return VaultPlain.parse(
      await core.open(record.box, key, { vaultId: record.vaultId, version: record.seen }, "local"),
    );
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64uDecode(record.iv) as BufferSource },
    key,
    b64uDecode(record.ciphertext) as BufferSource,
  );
  return LocalPlain.parse(JSON.parse(utf8Decode(new Uint8Array(bytes))));
}
async function sealed<R extends WalletRecord>(record: R, plain: VaultPlain, key: CryptoKey): Promise<R> {
  if (record.v === 2) {
    const meta = { vaultId: record.vaultId, version: record.seen };
    return { ...record, box: await core.seal(plain, key, meta, "local") };
  }
  const iv = randomBytes(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    utf8Encode(JSON.stringify(plain)) as BufferSource,
  );
  return { ...record, iv: b64uEncode(iv), ciphertext: b64uEncode(new Uint8Array(ciphertext)) };
}

/** An open wallet. `name` is the username as typed, or the wallet email. */
export interface OpenWallet {
  id: string;
  name: string;
  vault: VaultPlain;
  key: CryptoKey;
  /** The bytes of `key`, right after an unlock. The store overwrites them at once. */
  raw?: Uint8Array;
  /**
   * Only for a synced wallet. `authKey` is for one login right after the unlock and is not kept.
   * `hadSession`: opened by a reload; did the server know this tab before it?
   */
  synced?: { vaultId: string; authKey?: string; hadSession?: boolean };
}

async function unlockRecord(record: WalletRecord, name: string, passphrase: string) {
  if (record.v === 1) {
    const { key, raw } = await deriveKey(passphrase, record.kdf);
    const vault = await openBox(record, key).catch(() => {
      throw new VaultError("WRONG_PASSPHRASE");
    });
    if (record.kdf.iterations >= KDF_ITERATIONS) return { record, vault, key, raw };
    const kdf = newKdf();
    const stronger = await deriveKey(passphrase, kdf);
    return { record: await sealed({ ...record, kdf }, vault, stronger.key), vault, ...stronger };
  }
  const { authKey, wrapKey } = await core.deriveKeys(name, passphrase, record.salt, record.suite);
  const { key, raw } = await core.unwrapRaw(record.wrapped, wrapKey, record).catch(() => {
    throw new VaultError("WRONG_PASSPHRASE");
  });
  const vault = await openBox(record, key).catch(() => {
    throw new VaultError("UNREADABLE");
  });
  return { record, vault, key, raw, synced: { vaultId: record.vaultId, authKey } };
}

/** Which account the unlock page belongs to, and whether this browser has any wallet. */
export const readDevice = (): Promise<{
  exists: boolean;
  active: { id: string; username: string } | null;
}> =>
  onDisk(async (db) => {
    const active = z
      .object({ id: z.string(), username: z.string() })
      .safeParse(await db.get("meta", ACTIVE)).data;
    const halves = await readReload(db);
    if (halves) await writeReload(db, halves.id, halves.tabs);
    return {
      exists: (await db.count("wallets")) > 0 || (await db.getKey("meta", OLD_VAULT)) !== undefined,
      active: active && (await db.getKey("wallets", active.id)) !== undefined ? active : null,
    };
  });

/** After signing out nothing in plain text says who used this browser. */
export const forgetActive = (): Promise<void> =>
  onDisk(async (db) => {
    const { store: meta, done } = db.transaction("meta", "readwrite");
    await Promise.all([meta.delete(ACTIVE), meta.delete(RELOAD), done]);
  });

/** Of one account: opening another one replaces it, so its tabs start locked. */
const ReloadRecord = z.object({
  id: z.string(),
  tabs: z.record(
    z.string(),
    z.object({
      box: z.object({ iv: z.string(), ct: z.string() }),
      lastActivity: z.number(),
      hadSession: z.boolean(),
    }),
  ),
});
type ReloadRecord = z.infer<typeof ReloadRecord>;
const isRecent = (time: number): boolean => time <= Date.now() && Date.now() - time < AUTO_LOCK_IDLE_MS;
/** Halves of tabs that were closed or left alone for too long go with every write. */
async function writeReload(db: IDBPDatabase, id: string, tabs: ReloadRecord["tabs"]): Promise<void> {
  const recent = Object.entries(tabs).filter(([, tab]) => isRecent(tab.lastActivity));
  if (recent.length === 0) await db.delete("meta", RELOAD);
  else await db.put("meta", { id, tabs: Object.fromEntries(recent) } satisfies ReloadRecord, RELOAD);
}
const readReload = async (db: IDBPDatabase): Promise<ReloadRecord | undefined> =>
  ReloadRecord.safeParse(await db.get("meta", RELOAD)).data;

/** Lets this tab open the wallet again after a reload. `alone`: the key is new, so no other tab may. */
export const keepForReload = (id: string, raw: Uint8Array, by: TabSecret, alone: boolean): Promise<void> =>
  onDisk(async (db) => {
    const known = await readReload(db);
    const others = known?.id === id && !alone ? known.tabs : {};
    const box = await core.sealForReload(raw, by.secret, id);
    await writeReload(db, id, { ...others, [by.tab]: { box, lastActivity: Date.now(), hadSession: false } });
  });
/** Never brings a half back: a lock in another tab may have deleted it. */
export const noteActivity = (tab: string, lastActivity: number, hadSession: boolean): Promise<void> =>
  onDisk(async (db) => {
    const known = await readReload(db);
    const mine = known?.tabs[tab];
    if (known && mine)
      await writeReload(db, known.id, { ...known.tabs, [tab]: { ...mine, lastActivity, hadSession } });
  });
/** Of every tab: a lock in one of them counts for the next reload of the others. */
export const forgetReload = (): Promise<void> => onDisk((db) => db.delete("meta", RELOAD));

/** Opens the active wallet for a tab that was reloaded, or deletes its half and returns null. */
export const reopen = (by: TabSecret): Promise<{ wallet: OpenWallet; lastActivity: number } | null> =>
  onDisk(async (db) => {
    const known = await readReload(db);
    const mine = known?.tabs[by.tab];
    try {
      const active = z
        .object({ id: z.string(), username: z.string() })
        .parse(await db.get("meta", ACTIVE));
      if (!mine || known.id !== active.id || !isRecent(mine.lastActivity)) throw new VaultError("VAULT_LOCKED");
      const { id, username: name } = active;
      const key = await core.openAfterReload(mine.box, by.secret, id);
      const record = await readWallet(db, id);
      const vault = await openBox(record, key);
      const synced = record.v === 2 ? { vaultId: record.vaultId, hadSession: mine.hadSession } : undefined;
      return { wallet: { id, name, vault, key, synced }, lastActivity: mine.lastActivity };
    } catch {
      if (known && mine) {
        const others = Object.fromEntries(Object.entries(known.tabs).filter(([tab]) => tab !== by.tab));
        await writeReload(db, known.id, others);
      }
      return null;
    }
  });

/** What this browser has under a name. `dirty`: it holds something that the server does not have. */
export const findWallet = (name: string): Promise<{ synced: boolean; dirty: boolean } | null> =>
  onDisk(async (db) => {
    const record: unknown = await db.get("wallets", await accountId(name));
    if (record === undefined) return null;
    const synced = SyncedRecord.safeParse(record).data;
    return { synced: synced !== undefined, dirty: synced?.dirty ?? false };
  });

/** A wallet that exists only on this device. */
export const createVault = (
  name: string,
  passphrase: string,
  mailboxes: Record<string, string> = {},
): Promise<OpenWallet> =>
  onDisk(async (db) => {
    const id = await accountId(name);
    if ((await db.getKey("wallets", id)) !== undefined) throw new VaultError("OTHER_WALLET");
    const kdf = newKdf();
    const { key, raw } = await deriveKey(passphrase, kdf);
    const vault: VaultPlain = { ...core.emptyVault(), mailboxes };
    const empty: LocalRecord = { v: 1, kdf, iv: "", ciphertext: "", createdAt: new Date().toISOString() };
    await store(db, { id, username: name }, await sealed(empty, vault, key));
    return { id, name, vault, key, raw };
  });

/** Writes a wallet and makes it the active one, in one transaction. */
async function store(
  db: IDBPDatabase,
  active: { id: string; username: string },
  record: WalletRecord,
  receiptsMoved = false,
): Promise<void> {
  const tx = db.transaction(["wallets", "meta", "receipts"], "readwrite");
  await Promise.all([
    tx.objectStore("wallets").put(record, active.id),
    tx.objectStore("meta").put(active, ACTIVE),
    ...(receiptsMoved
      ? [tx.objectStore("receipts").clear(), tx.objectStore("meta").delete(RECEIPTS_OF)]
      : []),
    tx.done,
  ]);
}

/** Opens a wallet of this browser. The server is not asked. */
export const openVault = (name: string, passphrase: string): Promise<OpenWallet> =>
  onDisk(async (db) => {
    const id = await accountId(name);
    const known: unknown = await db.get("wallets", id);
    const old: unknown = known === undefined ? await db.get("meta", OLD_VAULT) : undefined;
    if (known === undefined && old === undefined) throw new VaultError("NO_WALLET");
    // Not written by this wallet: no passphrase opens it.
    const found = WalletRecord.safeParse(known ?? old);
    if (!found.success) throw new VaultError("WRONG_PASSPHRASE");
    const opened = await unlockRecord(found.data, name, passphrase);
    if (old !== undefined && !(await moveOldWallet(db, old, name))) throw new VaultError("OTHER_WALLET");

    let { record, vault } = opened;
    const receiptsWaiting = (await db.get("meta", RECEIPTS_OF)) === id;
    if (receiptsWaiting) {
      const rows: unknown[] = await db.getAll("receipts");
      const receipts = rows.flatMap((row) => Receipt.safeParse(row).data ?? []);
      vault = core.merge(vault, { ...core.emptyVault(), receipts });
      record = await sealed(record, vault, opened.key);
    }
    await store(db, { id, username: name }, record, receiptsWaiting);
    return { id, name, vault, key: opened.key, raw: opened.raw, synced: opened.synced };
  });

async function readWallet(db: IDBPDatabase, id: string): Promise<WalletRecord> {
  const record = WalletRecord.safeParse(await db.get("wallets", id));
  if (!record.success) throw new VaultError("NO_WALLET");
  return record.data;
}
const unreadable = () => {
  throw new VaultError("UNREADABLE");
};

/** Applies a change to the stored vault, not to a copy in memory that another tab may have outrun. */
export const updateVault = (
  id: string,
  key: CryptoKey,
  change: (vault: VaultPlain) => VaultPlain,
): Promise<VaultPlain> =>
  onDisk(async (db) => {
    const record = await readWallet(db, id);
    const next = change(await openBox(record, key).catch(unreadable));
    const changed = record.v === 2 ? { ...record, rev: record.rev + 1, dirty: true } : record;
    await db.put("wallets", await sealed(changed, next, key), id);
    return next;
  });

/** Is this the passphrase of a wallet that is only on this device? */
export const checkPassphraseOf = (id: string, name: string, passphrase: string): Promise<void> =>
  onDisk(async (db) => void (await unlockRecord(await readWallet(db, id), name, passphrase)));

/** How the vault key of a synced wallet is wrapped. */
export type WrappedVaultKey = Pick<SyncedRecord, "vaultId" | "suite" | "salt" | "keyEpoch" | "wrapped">;
export const readWrappedKey = (id: string): Promise<WrappedVaultKey> =>
  onDisk(async (db) => {
    const record = await readWallet(db, id);
    if (record.v !== 2) throw new VaultError("OTHER_WALLET");
    const { vaultId, suite, salt, keyEpoch, wrapped } = record;
    return { vaultId, suite, salt, keyEpoch, wrapped };
  });
/** Only after the server took the new passphrase. The vault key and the data stay the same. */
export const saveWrappedKey = (id: string, next: WrappedVaultKey): Promise<void> =>
  onDisk(async (db) => {
    const record = await readWallet(db, id);
    if (record.v !== 2 || record.vaultId !== next.vaultId) throw new VaultError("OTHER_WALLET");
    if (next.keyEpoch > record.keyEpoch) await db.put("wallets", { ...record, ...next }, id);
  });

/** What the server does not have yet, or null. */
export interface Upload {
  vault: VaultPlain;
  vaultId: string;
  baseVersion: number;
  rev: number;
}
export const readUpload = (id: string, key: CryptoKey): Promise<Upload | null> =>
  onDisk(async (db) => {
    const record = await readWallet(db, id);
    if (record.v !== 2 || !record.dirty) return null;
    const vault = await openBox(record, key).catch(unreadable);
    return { vault, vaultId: record.vaultId, baseVersion: record.seen, rev: record.rev };
  });
/** The server has it. A change that was made meanwhile stays `dirty`. */
export const confirmUpload = (id: string, key: CryptoKey, { baseVersion, rev }: Upload): Promise<void> =>
  onDisk(async (db) => {
    const record = await readWallet(db, id);
    if (record.v !== 2 || record.seen !== baseVersion) return;
    const vault = await openBox(record, key).catch(unreadable);
    const next = { ...record, seen: baseVersion + 1, dirty: record.rev !== rev };
    await db.put("wallets", await sealed(next, vault, key), id);
  });

/** The state of the stored copy: any tab may have changed it. */
export const readRevision = (id: string): Promise<{ seen: number; rev: number }> =>
  onDisk(async (db) => {
    const record = await readWallet(db, id);
    if (record.v !== 2) throw new VaultError("OTHER_WALLET");
    return { seen: record.seen, rev: record.rev };
  });
export const readVault = (id: string, key: CryptoKey): Promise<VaultPlain> =>
  onDisk(async (db) => openBox(await readWallet(db, id), key).catch(unreadable));

/** Nothing on this device changes when this throws. */
async function mergeRemote(record: SyncedRecord, key: CryptoKey, remote: VaultResponse) {
  if (remote.vaultId !== record.vaultId) throw new VaultError("OTHER_WALLET");
  if (remote.version < record.seen || remote.keyEpoch < record.keyEpoch) throw new VaultError("ROLLED_BACK");
  const theirs = await readRemote(key, remote);
  const vault = core.merge(await openBox(record, key).catch(unreadable), theirs);
  const next = { ...record, seen: remote.version, dirty: !core.sameVault(vault, theirs) };
  return { vault, record: next };
}
export const readRemote = (key: CryptoKey, remote: VaultResponse): Promise<VaultPlain> =>
  core
    .open(remote.box, key, remote)
    .then((plain) => VaultPlain.parse(plain))
    .catch(unreadable);

/**
 * Merges what the server sent into the open wallet. Its wrapped key is not taken over: only a login
 * proves that it fits the passphrase, and a wrong one would close the local copy forever.
 */
export const takeRemote = (id: string, key: CryptoKey, remote: VaultResponse): Promise<VaultPlain> =>
  onDisk(async (db) => {
    const record = await readWallet(db, id);
    if (record.v !== 2) throw new VaultError("OTHER_WALLET");
    const merged = await mergeRemote(record, key, remote);
    await db.put("wallets", await sealed(merged.record, merged.vault, key), id);
    return merged.vault;
  });

const newRecord = ({ vaultId, suite, salt, keyEpoch, wrapped, version }: VaultResponse): SyncedRecord => ({
  ...{ v: 2, vaultId, suite, salt, keyEpoch, wrapped },
  ...{ seen: version, rev: 0, dirty: false, box: { iv: "", ct: "" } },
});

/**
 * Turns a wallet of this device into the copy of a synced one, in one transaction. What was changed
 * here since the upload is merged and stays `dirty`. `name` may be a new username.
 */
export const replaceWithSynced = (
  local: { id: string; key: CryptoKey },
  name: string,
  { key, raw }: core.RawKey,
  remote: VaultResponse,
): Promise<OpenWallet> =>
  onDisk(async (db) => {
    const id = await accountId(name);
    const old = await readWallet(db, local.id);
    if (old.v !== 1) throw new VaultError("OTHER_WALLET");
    if (id !== local.id && (await db.getKey("wallets", id)) !== undefined) throw new VaultError("OTHER_WALLET");
    const theirs = await readRemote(key, remote);
    const vault = core.merge(await openBox(old, local.key).catch(unreadable), theirs);
    const dirty = !core.sameVault(vault, theirs);
    const record = await sealed({ ...newRecord(remote), dirty }, vault, key);
    // Whoever signed out meanwhile stays signed out.
    const active = z.object({ id: z.string() }).safeParse(await db.get("meta", ACTIVE)).data;
    const tx = db.transaction(["wallets", "meta"], "readwrite");
    await Promise.all([
      ...(id === local.id ? [] : [tx.objectStore("wallets").delete(local.id)]),
      tx.objectStore("wallets").put(record, id),
      ...(active?.id === local.id ? [tx.objectStore("meta").put({ id, username: name }, ACTIVE)] : []),
      tx.done,
    ]);
    return { id, name, vault, key, raw, synced: { vaultId: remote.vaultId } };
  });

/** Saves a vault after a login that unwrapped `key`, and merges it with a copy that is here already. */
export const saveLogin = (name: string, { key, raw }: core.RawKey, remote: VaultResponse): Promise<OpenWallet> =>
  onDisk(async (db) => {
    const id = await accountId(name);
    const { vaultId, suite, salt, keyEpoch, wrapped } = remote;
    const here: unknown = await db.get("wallets", id);
    let record: SyncedRecord;
    let vault: VaultPlain;
    if (here === undefined) {
      vault = await readRemote(key, remote);
      record = newRecord(remote);
    } else {
      const known = SyncedRecord.safeParse(here);
      if (!known.success) throw new VaultError("OTHER_WALLET");
      const merged = await mergeRemote(known.data, key, remote);
      vault = merged.vault;
      record = { ...merged.record, suite, salt, keyEpoch, wrapped };
    }
    await store(db, { id, username: name }, await sealed(record, vault, key));
    return { id, name, vault, key, raw, synced: { vaultId } };
  });

/**
 * Removes a wallet from this browser; the others stay. Without an id it is the only one here, and
 * with several nothing is removed: nobody said which.
 */
export const removeWallet = (id: string | null): Promise<void> =>
  onDisk(async (db) => {
    const all = await db.getAllKeys("wallets");
    const target = id ?? (all.length === 1 ? all[0]! : null);
    const isActive =
      z.object({ id: z.string() }).safeParse(await db.get("meta", ACTIVE)).data?.id === target;
    const oldOnly = target === null && all.length === 0;
    const withReceipts = oldOnly || (target !== null && (await db.get("meta", RECEIPTS_OF)) === target);
    const tx = db.transaction(["wallets", "meta", "receipts"], "readwrite");
    const meta = tx.objectStore("meta");
    await Promise.all([
      ...(target === null ? [] : [tx.objectStore("wallets").delete(target)]),
      ...(oldOnly ? [meta.delete(OLD_VAULT), meta.delete(OLD_PROFILE)] : []),
      ...(isActive ? [meta.delete(ACTIVE), meta.delete(RELOAD)] : []),
      ...(withReceipts ? [tx.objectStore("receipts").clear(), meta.delete(RECEIPTS_OF)] : []),
      tx.done,
    ]);
  });
