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
  /** Opened without the server, and there is no session: only the passphrase helps. */
  | "LOGIN_NEEDED"
  | "TOO_LARGE"
  /** The server showed an older copy than this device has seen. Nothing here was changed. */
  | "ROLLED_BACK"
  | "UNREADABLE";
export const useSyncStore = create<{ state: SyncState }>(() => ({ state: "OFF" }));

/** Why the wallet locked by itself. */
export type LockReason = "SESSION_ENDED" | "PASSPHRASE_CHANGED";
/** What the wallet store does for the sync; the store imports this file, not the other way round. */
export interface SyncHost {
  /** Shows a vault, but only while its key is still the open one. */
  show: (key: CryptoKey, vault: VaultPlain) => void;
  lock: (reason: LockReason) => void;
}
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
  logout: () =>
    apiFetch("/api/v1/vault/logout", { method: "POST", signal: AbortSignal.timeout(TIMEOUT_MS) }),
};

/**
 * One call at a time over all tabs. They share one cookie, so the order counts too: a slow logout must
 * not end the session of the next account.
 */
const serial = <T>(work: () => Promise<T>): Promise<T> =>
  navigator.locks.request("proofpass-sync", work) as Promise<T>;

/** Creates an account: first on the server, then here. When the server says no, nothing is created. */
export async function signUp(name: string, passphrase: string): Promise<OpenWallet> {
  const username = normalUsername(name);
  if (!username) throw new Error("BAD_USERNAME");
  if (await disk.walletKind(username)) throw new VaultError("OTHER_WALLET");
  const meta = { vaultId: crypto.randomUUID() as string, suite: core.SUITE, keyEpoch: 1, version: 1 } as const;
  const salt = randomB64u(16);
  const { authKey, wrapKey } = await core.deriveKeys(username, passphrase, salt, meta.suite);
  const raw = randomBytes(32);
  const wrapped = await core.wrapVaultKey(raw, wrapKey, meta);
  raw.fill(0);
  const key = await core.unwrapVaultKey(wrapped, wrapKey, meta);
  const box = await core.seal(core.emptyVault(), key, meta);
  const { version, ...account } = meta;
  return serial(async () => {
    await vaultFetch.signup({ username, salt, authKey, wrapped, box, ...account });
    return disk.saveLogin(username, key, { ...account, version, salt, wrapped, box } as VaultResponse);
  });
}

/** Opens an account of the server on this device. A failed login leaves nothing here. */
const logIn = (username: string, passphrase: string): Promise<OpenWallet> =>
  serial(async () => {
    const { suite, salt } = await vaultFetch.params(username);
    const { authKey, wrapKey } = await core.deriveKeys(username, passphrase, salt, suite);
    const remote = await vaultFetch.login(username, authKey).catch((e: unknown) => {
      throw e instanceof ApiError && e.code === "INVALID_CREDENTIALS" ? new VaultError("WRONG_PASSPHRASE") : e;
    });
    // The salt is stored with the wrapped key, so it must be the one that made this wrap key.
    const key =
      remote.salt === salt && remote.suite === suite
        ? await core.unwrapVaultKey(remote.wrapped, wrapKey, remote).catch(() => null)
        : null;
    if (!key) throw new VaultError("UNREADABLE");
    return disk.saveLogin(username, key, remote);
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
    const kind = username && (await disk.walletKind(username));
    if (!username || kind === "LOCAL") throw local;
    try {
      return await logIn(username, passphrase);
    } catch (e) {
      // Without the server the answer of this browser stands.
      throw kind === "SYNCED" && e instanceof ApiError ? local : e;
    }
  }
}

interface Current {
  id: string;
  vaultId: string;
  key: CryptoKey;
  /** The server accepted a call for this wallet since it was opened. */
  session: boolean;
  queued: boolean;
  pull: boolean;
  /** The stored copy that this tab showed last. */
  shown: string;
}
let current: Current | null = null;

/** The wallet was locked or changed while the server answered: the answer is dropped. */
class Dropped extends Error {}
class TooLarge extends Error {}
const still = (c: Current): void => {
  if (c !== current) throw new Dropped();
};

function stateAfter(c: Current, e: unknown): SyncState {
  if (e instanceof TooLarge) return "TOO_LARGE";
  if (e instanceof VaultError) return e.code === "ROLLED_BACK" ? "ROLLED_BACK" : "UNREADABLE";
  if (e instanceof ApiError && e.code === "INVALID_CREDENTIALS") host?.lock("PASSPHRASE_CHANGED");
  else if (e instanceof ApiError && e.code === "UNAUTHENTICATED") {
    // Locking a wallet that never had a session would keep its owner out without a way to change it.
    if (!c.session) return "LOGIN_NEEDED";
    host?.lock("SESSION_ENDED");
  }
  return "WAITING";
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
    if (box.ct.length > MAX_VAULT_CHARS) throw new TooLarge();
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
  if (!wallet || !synced) {
    current = null;
    useSyncStore.setState({ state: "OFF" });
    return;
  }
  const { id, key, name } = wallet;
  const { vaultId, authKey } = synced;
  const c: Current = { id, key, vaultId, session: !authKey, queued: false, pull: false, shown: "" };
  current = c;
  useSyncStore.setState({ state: "WAITING" });
  if (!authKey) return request(c, false);
  void attempt(c, async () => {
    const remote = await vaultFetch.login(normalUsername(name)!, authKey);
    still(c);
    c.session = true;
    await take(c, remote);
    await exchange(c, false);
  });
}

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
    if (current && !document.hidden && useSyncStore.getState().state !== "LOGIN_NEEDED") request(current, true);
  };
  window.setInterval(pull, POLL_MS);
  window.addEventListener("online", pull);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) pull();
    else if (current) request(current, false);
  });
}
