"use client";

/**
 * Keeps the open wallet and its encrypted copy on the server the same (DV-80). Everything is saved on
 * this device first: a network error can delay the copy, but never lose a credential.
 */
import { MAX_VAULT_CHARS, VaultParamsResponse, VaultResponse, VaultVersionResponse } from "@proofpass/core/api/vault";
import { randomB64u, randomBytes } from "@proofpass/core/encoding";
import { normalUsername } from "@proofpass/core/username";
import { create } from "zustand";
import { apiFetch, ApiError } from "@/lib/api-client";
import { isWalletSyncEnabled } from "@/lib/features";
import * as core from "./vault-core";
import * as disk from "./vault";
import { VaultError, type OpenWallet, type VaultPlain } from "./vault";

const POLL_MS = 30_000;
/** A full vault on a slow phone takes a while. */
const TIMEOUT_MS = 60_000;
const MAX_CONFLICTS = 10;

export type SyncState =
  /** This wallet has no copy on the server, or no wallet is open. */
  | "OFF"
  | "SYNCED"
  /** Something is on its way, or the server can't be reached. It is tried again. */
  | "WAITING"
  /** Opened without the server, so there is no session: only the passphrase helps. */
  | "PAUSED"
  | "TOO_LARGE"
  /** The server showed an older copy than this device has seen. Nothing here was changed. */
  | "ROLLED_BACK"
  | "UNREADABLE";
export const useSyncStore = create<{
  state: SyncState;
  /** The last upload was close to the limit. */
  almostFull: boolean;
}>(() => ({ state: "OFF", almostFull: false }));
/** Has the open wallet a copy on the server? Texts about "this device" depend on it, not on the switch. */
export const useIsSynced = (): boolean => useSyncStore((s) => s.state !== "OFF");
/** 1.5 of 2 MB. */
const ALMOST_FULL_CHARS = MAX_VAULT_CHARS * 0.75;

/** Why the wallet locked by itself. */
export type LockReason = "SESSION_ENDED" | "PASSPHRASE_CHANGED";
/** What the wallet store does for the sync; the store imports this file, not the other way round. */
export interface SyncHost {
  /** Shows a vault, but only while its key is still the open one. */
  show: (key: CryptoKey, vault: VaultPlain) => void;
  lock: (reason: LockReason) => void;
}
/** More than the server takes. */
export class TooLargeError extends Error {}

let host: SyncHost | null = null;
export const connectSync = (h: SyncHost): void => void (host = h);

const vaultFetch = {
  params: (username: string) =>
    apiFetch("/api/v1/vault/params", {
      method: "POST",
      body: { username },
      schema: VaultParamsResponse,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  signup: (body: object) =>
    apiFetch("/api/v1/vault/signup", { method: "POST", body, signal: AbortSignal.timeout(TIMEOUT_MS) }),
  login: (username: string, authKey: string) =>
    apiFetch("/api/v1/vault/login", {
      method: "POST",
      body: { username, authKey },
      schema: VaultResponse,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  /** Null when the server has no newer version. */
  read: (vaultId: string, seen: number) =>
    apiFetch("/api/v1/vault", {
      headers: { "x-vault-id": vaultId, "if-none-match": `"${seen}"` },
      schema: VaultResponse,
      allowNotModified: true,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  write: (vaultId: string, baseVersion: number, box: core.Box) =>
    apiFetch("/api/v1/vault", {
      method: "PUT",
      headers: { "x-vault-id": vaultId },
      body: { baseVersion, box },
      schema: VaultVersionResponse,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  rekey: (vaultId: string, body: object) =>
    apiFetch("/api/v1/vault/rekey", {
      method: "POST",
      headers: { "x-vault-id": vaultId },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  remove: (vaultId: string, authKey: string) =>
    apiFetch("/api/v1/vault", {
      method: "DELETE",
      headers: { "x-vault-id": vaultId },
      body: { authKey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  logout: () =>
    apiFetch("/api/v1/vault/logout", { method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS) }),
};

/**
 * One call at a time over all tabs. They share one cookie, so the order counts too: a slow logout must
 * not end the session of the next account.
 */
const serial = <T>(work: () => Promise<T>): Promise<T> =>
  navigator.locks.request("proofpass-sync", work) as Promise<T>;

/** A vault of the server, with the keys that open it. */
interface Account extends core.RawKey {
  wrapKey: CryptoKey;
  remote: VaultResponse;
}

/** Creates an account on the server that starts with `vault`. */
async function register(username: string, passphrase: string, vault: VaultPlain): Promise<Account> {
  const meta = { vaultId: crypto.randomUUID() as string, suite: core.SUITE, keyEpoch: 1, version: 1 } as const;
  const salt = randomB64u(16);
  const { authKey, wrapKey } = await core.deriveKeys(username, passphrase, salt, meta.suite);
  const { key, raw } = await core.importRaw(randomBytes(32));
  const wrapped = await core.wrapVaultKey(raw, wrapKey, meta);
  const box = await core.seal(vault, key, meta);
  if (box.ct.length > MAX_VAULT_CHARS) throw new TooLargeError();
  const { version, ...account } = meta;
  await vaultFetch.signup({ username, salt, authKey, wrapped, box, ...account });
  return { key, raw, wrapKey, remote: { ...account, version, salt, wrapped, box } };
}
async function enterAccount(username: string, passphrase: string): Promise<Account> {
  const { suite, salt } = await vaultFetch.params(username);
  const { authKey, wrapKey } = await core.deriveKeys(username, passphrase, salt, suite);
  const remote = await vaultFetch.login(username, authKey).catch((e: unknown) => {
    throw e instanceof ApiError && e.code === "INVALID_CREDENTIALS" ? new VaultError("WRONG_PASSPHRASE") : e;
  });
  // The salt is stored with the wrapped key, so it must be the one that made this wrap key.
  const opened =
    remote.salt === salt && remote.suite === suite
      ? await core.unwrapRaw(remote.wrapped, wrapKey, remote).catch(() => null)
      : null;
  if (!opened) throw new VaultError("UNREADABLE");
  return { ...opened, wrapKey, remote };
}

/** Creates an account: first on the server, then here. When the server says no, nothing is created. */
export async function signUp(name: string, passphrase: string): Promise<OpenWallet> {
  const username = normalUsername(name);
  if (!username) throw new Error("BAD_USERNAME");
  if (await disk.findWallet(username)) throw new VaultError("OTHER_WALLET");
  return serial(async () => {
    const { remote, ...keys } = await register(username, passphrase, core.emptyVault());
    return disk.saveLogin(username, keys, remote);
  });
}

/** Opens an account of the server on this device. A failed login leaves nothing here. */
const logIn = (username: string, passphrase: string): Promise<OpenWallet> =>
  serial(async () => {
    const { remote, ...keys } = await enterAccount(username, passphrase);
    return disk.saveLogin(username, keys, remote);
  });

/**
 * Brings a wallet that is only on this device to the server. A taken name that opens with the same
 * passphrase belongs to the same person, so both wallets become one. Nothing changes here: the caller
 * replaces the local wallet with the result, which was downloaded again and holds everything.
 */
export const uploadLocalWallet = (
  local: { id: string; key: CryptoKey },
  username: string,
  passphrase: string,
): Promise<core.RawKey & { remote: VaultResponse }> =>
  serial(async () => {
    const mine = await disk.readVault(local.id, local.key);
    const { wrapKey, raw: first, remote: found } = await register(username, passphrase, mine).catch((e: unknown) => {
      if (e instanceof ApiError && e.code === "ALREADY_EXISTS") return enterAccount(username, passphrase);
      throw e;
    });
    first.fill(0);
    for (let round = 0; round <= MAX_CONFLICTS; round++) {
      const remote = await vaultFetch.read(found.vaultId, 0);
      const opened = remote && (await core.unwrapRaw(remote.wrapped, wrapKey, remote).catch(() => null));
      if (!opened) throw new VaultError("UNREADABLE");
      const { key, raw } = opened;
      const theirs = await disk.readRemote(key, remote);
      const both = core.merge(theirs, mine);
      if (core.sameVault(both, theirs)) return { key, raw, remote };
      raw.fill(0);
      const { vaultId, version } = remote;
      const box = await core.seal(both, key, { vaultId, version: version + 1 });
      if (box.ct.length > MAX_VAULT_CHARS) throw new TooLargeError();
      await vaultFetch.write(vaultId, version, box).catch((e: unknown) => {
        if (!(e instanceof ApiError && e.code === "VERSION_CONFLICT")) throw e;
      });
    }
    throw new VaultError("UNREADABLE");
  });

/**
 * Changes the passphrase of the open wallet, on the server first. `UNKNOWN`: the connection dropped
 * after the question was sent. This device then keeps the old one, and the next login finds out which
 * is right: the old one is refused by the server, or the new one is.
 */
export const changePassphrase = (
  wallet: { id: string; name: string },
  present: string,
  next: string,
): Promise<"CHANGED" | "UNKNOWN"> =>
  serial(async () => {
    const meta = await disk.readWrappedKey(wallet.id);
    const username = normalUsername(wallet.name)!;
    const old = await core.deriveKeys(username, present, meta.salt, meta.suite);
    const salt = randomB64u(16);
    const fresh = await core.deriveKeys(username, next, salt, core.SUITE);
    const { vaultId } = meta;
    const nextMeta = { vaultId, suite: core.SUITE, salt, keyEpoch: meta.keyEpoch + 1 } as const;
    const wrapped = await core
      .rewrapVaultKey(meta.wrapped, { wrapKey: old.wrapKey, meta }, { wrapKey: fresh.wrapKey, meta: nextMeta })
      .catch(() => {
        throw new VaultError("WRONG_PASSPHRASE");
      });
    // Also when there is no session. If this fails, nothing was asked for yet.
    await vaultFetch.login(username, old.authKey);
    if (current?.id === wallet.id) Object.assign(current, { session: true, refused: false });
    const { suite, keyEpoch } = nextMeta;
    const body = { currentAuthKey: old.authKey, authKey: fresh.authKey, suite, salt, keyEpoch, wrapped };
    try {
      await vaultFetch.rekey(vaultId, body);
      await disk.saveWrappedKey(wallet.id, { ...nextMeta, wrapped });
      return "CHANGED";
    } catch (e) {
      // A clear no of the server changed nothing. Everything else leaves the question open.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) throw e;
      return "UNKNOWN";
    } finally {
      if (current?.id === wallet.id) request(current, true);
    }
  });

/**
 * Deletes the copy on the server, with its history and every session. `UNKNOWN`: the connection
 * dropped after the question was sent. The wallet on this device is not touched here.
 */
export const deleteRemote = (
  wallet: { id: string; name: string },
  passphrase: string,
): Promise<"DELETED" | "UNKNOWN"> =>
  serial(async () => {
    const meta = await disk.readWrappedKey(wallet.id);
    const username = normalUsername(wallet.name)!;
    const { authKey, wrapKey } = await core.deriveKeys(username, passphrase, meta.salt, meta.suite);
    await core.unwrapVaultKey(meta.wrapped, wrapKey, meta).catch(() => {
      throw new VaultError("WRONG_PASSPHRASE");
    });
    await vaultFetch.login(username, authKey);
    try {
      await vaultFetch.remove(meta.vaultId, authKey);
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) throw e;
      return "UNKNOWN";
    }
    // Nothing may be asked for it any more, or the answer 401 would say that the session ended.
    if (current?.id === wallet.id) current = null;
    return "DELETED";
  });

/**
 * Opens the wallet of this browser, or else the one on the server. A synced wallet that does not open
 * here is asked for once more there: its passphrase may have been changed on another device.
 */
export async function openWallet(name: string, passphrase: string): Promise<OpenWallet> {
  try {
    return await disk.openVault(name, passphrase);
  } catch (local) {
    const mayBeThere =
      local instanceof VaultError && (local.code === "WRONG_PASSPHRASE" || local.code === "NO_WALLET");
    const username = isWalletSyncEnabled() && mayBeThere ? normalUsername(name) : null;
    if (!username) throw local;
    const here = await disk.findWallet(username);
    try {
      return await logIn(username, passphrase);
    } catch (e) {
      // Without the server the answer of this browser stands.
      throw here && e instanceof ApiError ? local : e;
    }
  }
}

interface Current {
  id: string;
  vaultId: string;
  key: CryptoKey;
  /** The server accepted a call for this wallet since it was opened. */
  session: boolean;
  /** The server said that there is no session. Asking again does not help. */
  refused: boolean;
  queued: boolean;
  pull: boolean;
  /** The stored copy that this tab showed last. */
  shown: string;
}
let current: Current | null = null;

/** The wallet was locked or changed while the server answered: the answer is dropped. */
class Dropped extends Error {}
const still = (c: Current): void => {
  if (c !== current) throw new Dropped();
};

function stateAfter(c: Current, e: unknown): SyncState {
  if (e instanceof TooLargeError) return "TOO_LARGE";
  if (e instanceof VaultError) return e.code === "ROLLED_BACK" ? "ROLLED_BACK" : "UNREADABLE";
  if (e instanceof ApiError && e.code === "INVALID_CREDENTIALS") host?.lock("PASSPHRASE_CHANGED");
  else if (e instanceof ApiError && e.code === "UNAUTHENTICATED") {
    // Locking a wallet that never had a session would keep its owner out without a way to change it.
    if (c.session) host?.lock("SESSION_ENDED");
    else c.refused = true;
  }
  return c.session ? "WAITING" : "PAUSED";
}
const attempt = (c: Current, work: () => Promise<void>): Promise<void> =>
  serial(async () => {
    if (c !== current) return;
    let state: SyncState = "SYNCED";
    try {
      await work();
    } catch (e) {
      if (e instanceof Dropped) return;
      if (c === current) state = stateAfter(c, e);
    }
    if (c === current) useSyncStore.setState({ state: state === "SYNCED" && c.queued ? "WAITING" : state });
  }).catch(() => undefined);

async function take(c: Current, remote: VaultResponse): Promise<void> {
  still(c);
  const vault = await disk.takeRemote(c.id, c.key, remote);
  host?.show(c.key, vault);
}

/** Reads what is new, then sends what is new here, until both are the same. */
async function exchange(c: Current, pull: boolean): Promise<void> {
  for (let conflicts = 0; ; ) {
    if (pull) {
      const { seen, rev } = await disk.readRevision(c.id);
      const remote = await vaultFetch.read(c.vaultId, seen);
      still(c);
      c.session = true;
      if (remote) await take(c, remote);
      // Another tab may have changed the wallet and synced it already.
      else if (c.shown !== `${seen}.${rev}`) {
        host?.show(c.key, await disk.readVault(c.id, c.key));
        c.shown = `${seen}.${rev}`;
      }
    }
    const upload = await disk.readUpload(c.id, c.key);
    still(c);
    if (!upload) return;
    const { vaultId, baseVersion } = upload;
    const box = await core.seal(upload.vault, c.key, { vaultId, version: baseVersion + 1 });
    useSyncStore.setState({ almostFull: box.ct.length > ALMOST_FULL_CHARS });
    if (box.ct.length > MAX_VAULT_CHARS) throw new TooLargeError();
    still(c);
    try {
      const { version } = await vaultFetch.write(vaultId, baseVersion, box);
      still(c);
      c.session = true;
      if (version !== baseVersion + 1) throw new VaultError("UNREADABLE");
      await disk.confirmUpload(c.id, c.key, upload);
      pull = false;
    } catch (e) {
      // Another device was faster.
      if (!(e instanceof ApiError && e.code === "VERSION_CONFLICT") || ++conflicts > MAX_CONFLICTS) throw e;
      await new Promise((done) => setTimeout(done, 50 + randomBytes(1)[0]! * 2));
      still(c);
      pull = true;
    }
  }
}

/** Calls that wait for the same turn become one. */
function request(c: Current, pull: boolean): void {
  c.pull ||= pull;
  if (c.queued) return;
  c.queued = true;
  void attempt(c, () => {
    const now = c.pull;
    c.queued = false;
    c.pull = false;
    return exchange(c, now);
  });
}

/**
 * Follows the open wallet, or none. After an unlock it logs in with the auth key, which only this one
 * call holds; the wallet can be used meanwhile, and also when there is no network.
 */
export function followWallet(wallet: OpenWallet | null): void {
  const synced = isWalletSyncEnabled() ? wallet?.synced : undefined;
  useSyncStore.setState({ almostFull: false });
  if (!wallet || !synced) {
    current = null;
    useSyncStore.setState({ state: "OFF" });
    return;
  }
  const { id, key, name } = wallet;
  const { vaultId, authKey, hadSession } = synced;
  const session = hadSession ?? !authKey;
  const c: Current = { id, key, vaultId, session, refused: false, queued: false, pull: false, shown: "" };
  current = c;
  useSyncStore.setState({ state: "WAITING" });
  // After a reload nothing was read from the server yet.
  if (!authKey) return request(c, hadSession !== undefined);
  void attempt(c, async () => {
    const remote = await vaultFetch.login(normalUsername(name)!, authKey);
    still(c);
    c.session = true;
    await take(c, remote);
    await exchange(c, false);
  });
}

/** Has the server accepted this tab since the wallet was opened? */
export const hasSession = (): boolean => current?.session ?? false;

/** After every change of the wallet. */
export function pushChanges(): void {
  if (!current) return;
  if (useSyncStore.getState().state === "SYNCED") useSyncStore.setState({ state: "WAITING" });
  request(current, false);
}
/** Ends the session on the server. Without a network it ends there by itself. */
export function endSession(): void {
  if (isWalletSyncEnabled()) void serial(vaultFetch.logout).catch(() => undefined);
}

if (typeof window !== "undefined") {
  const pull = () => {
    if (current && !document.hidden && !current.refused) request(current, true);
  };
  window.setInterval(pull, POLL_MS);
  window.addEventListener("online", pull);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) pull();
    else if (current) request(current, false);
  });
}
