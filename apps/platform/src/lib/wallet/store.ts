"use client";

/**
 * Wallet state (SPEC §9.4). The decrypted vault lives only here, in memory. The key does too, apart
 * from the encrypted half that survives a reload (DV-81).
 */
import { createPresentation } from "@proofpass/core";
import { create } from "zustand";
import {
  AUTO_LOCK_HIDDEN_MS,
  AUTO_LOCK_IDLE_MS,
  LOCKOUT_COOLDOWN_MS,
  MAX_FAILED_ATTEMPTS,
} from "@/lib/store-constants";
import { normalUsername } from "@proofpass/core/username";
import { ApiError, messageOf } from "@/lib/api-client";
import { isWalletSyncEnabled } from "@/lib/features";
import { clearPendingOffer } from "./links";
import { forgetTabSecret, newTabSecret, readTabSecret } from "./reload";
import {
  changePassphrase,
  connectSync,
  deleteRemote,
  endSession,
  followWallet,
  hasSession,
  openWallet,
  pushChanges,
  signUp,
  TooLargeError,
  uploadLocalWallet,
  type LockReason,
} from "./sync";
import * as disk from "./vault";
import {
  VaultError,
  type OpenWallet,
  type OpenRequest,
  type Receipt,
  type ScannedCard,
  type VaultCredential,
  type VaultPlain,
} from "./vault";

const MAX_OPEN_REQUESTS = 20;
const WRONG_PASSPHRASE = "Wrong passphrase, or the wallet data has been changed.";
const OTHER_ACCOUNT = "Incorrect username or passphrase. Try again.";
export const WRONG_ACCOUNT = "Username or passphrase is wrong.";
export const NAME_TAKEN = "This username is taken. If it is yours, log in instead.";
export const BAD_USERNAME =
  "Choose a username (3–32 characters: letters, numbers, . _ -). Start and end with a letter or number.";
const UNREADABLE = "Your wallet data could not be read.";

export type Result = { ok: true } | { ok: false; error: string };
export type WalletStatus = "LOADING" | "UNAVAILABLE" | "NO_VAULT" | "LOCKED" | "UNLOCKED";

interface WalletState {
  status: WalletStatus;
  vault: VaultPlain | null;
  key: CryptoKey | null;
  /** The account that is open or locked now. Null after signing out: the next login names one. */
  accountId: string | null;
  username: string | null;
  /** Set when the wallet locked because of the server. */
  lockReason: LockReason | null;
  /** Did the browser promise to keep the data (`navigator.storage.persist`)? */
  persisted: boolean | null;
  lastActivity: number;
  hiddenSince: number | null;
  /** Of the open wallet. */
  receipts: Receipt[];
  failedAttempts: number;
  cooldownUntil: number | null;
  toastMessage: string | null;

  init: () => Promise<void>;
  /** `mailboxes` come with a wallet account (DV-52), which is never synced. */
  create: (passphrase: string, username: string, mailboxes?: Record<string, string>) => Promise<void>;
  /** After "Lock" only for the same account; after "Sign out" for any, here or on the server. */
  unlock: (passphrase: string, username: string) => Promise<Result>;
  /** Gives a wallet that is only on this device its encrypted copy on the server. */
  turnOnSync: (username: string, passphrase: string) => Promise<Result>;
  /** Only for a synced wallet. `known: false`: the connection dropped, and either may be right now. */
  changePassphrase: (present: string, next: string) => Promise<{ ok: true; known: boolean } | { ok: false; error: string }>;
  lock: () => void;
  /**
   * Forgets the account and everything decrypted, in every tab. The encrypted wallet stays here. The
   * memory is empty at once; the promise ends when the name is gone from the device too.
   */
  signOut: () => Promise<void>;
  /** Removes the wallet of this account from this browser. */
  reset: () => Promise<void>;
  /** Only for a synced wallet: deletes the copy on the server, and then the one in this browser. */
  deleteEverywhere: (passphrase: string) => Promise<Result>;
  /** `insteadOf`: the picture card that this credential replaces. */
  addCredential: (credential: VaultCredential, insteadOf?: string) => Promise<void>;
  removeCredential: (id: string) => Promise<void>;
  /** A card from a picture. It is kept apart from the credentials, so no request can find it. */
  addScan: (scan: Pick<ScannedCard, "type" | "fields">) => Promise<void>;
  removeScan: (id: string) => Promise<void>;
  /** The PDF that was chosen on a picture card, for the document page. Only in memory. */
  original: { card: ScannedCard; file: File } | null;
  setOriginal: (original: { card: ScannedCard; file: File } | null) => void;
  addOpenRequest: (request: OpenRequest) => Promise<void>;
  /** The request was closed somewhere else, so it leaves the inbox without a receipt. */
  dropOpenRequest: (requestId: string) => Promise<void>;
  /** Ends a request: the receipt is written and the request leaves the inbox. */
  finishRequest: (receipt: Omit<Receipt, "id" | "createdAt">) => Promise<void>;
  present: (credentialId: string, proof: ProofInput) => Promise<string>;
  removeReceipt: (id: string) => Promise<void>;
  clearReceipts: () => Promise<void>;
  showToast: (message: string | null) => void;
}

export interface ProofInput {
  disclose: string[];
  audience: string;
  nonce: string;
}

/** Everything in memory that belongs to one account. */
const CLOSED = {
  vault: null,
  key: null,
  receipts: [] as Receipt[],
  hiddenSince: null,
  original: null,
  toastMessage: null,
};
const NOBODY = { ...CLOSED, accountId: null, username: null, lockReason: null };

/** Tells the other tabs which account is open now; null: none. */
let accountChannel: BroadcastChannel | null = null;
interface AccountNews {
  accountId: string | null;
  /** The wallet has a new key: another tab with the same account must open it again. */
  replaced: boolean;
}
const announce = (accountId: string | null, replaced = false) =>
  accountChannel?.postMessage({ accountId, replaced } satisfies AccountNews);
/** While a wallet gets a new key, a change waits for it instead of failing with the old one. */
let replacing: Promise<unknown> = Promise.resolve();
let reads = 0;

/** Takes ids out of the wallet for good, on every device. */
const remove = (vault: VaultPlain, ids: string[]): VaultPlain => {
  const removed = { ...vault.removed, ...Object.fromEntries(ids.map((id) => [id, true as const])) };
  const stays = (id: string) => !Object.hasOwn(removed, id);
  return {
    ...vault,
    removed,
    credentials: vault.credentials.filter((c) => stays(c.id)),
    scans: vault.scans.filter((s) => stays(s.id)),
    openRequests: vault.openRequests.filter((r) => stays(r.requestId)),
    receipts: vault.receipts.filter((r) => stays(r.id)),
  };
};

export const useWalletStore = create<WalletState>((set, get) => {
  /** Changes the stored vault; the wallet locks when its data can no longer be opened. */
  async function update(change: (vault: VaultPlain) => VaultPlain): Promise<void> {
    await replacing;
    const { key, accountId } = get();
    if (!key || !accountId) throw new VaultError("VAULT_LOCKED");
    try {
      show(key, await disk.updateVault(accountId, key, change));
      if (get().key === key) pushChanges();
    } catch (e) {
      if (e instanceof VaultError && e.code !== "IDB_UNAVAILABLE" && get().key === key) get().lock();
      throw e;
    }
  }
  const show = (key: CryptoKey, vault: VaultPlain) => {
    if (get().key === key) set({ vault, receipts: vault.receipts });
  };
  const lockFor = (lockReason: LockReason | null) => {
    if (get().status !== "UNLOCKED") return;
    dropReload();
    followWallet(null);
    set({ ...CLOSED, status: "LOCKED", lockReason });
  };
  connectSync({ show, lock: lockFor });

  /** After this no reload opens the wallet, in no tab. */
  function dropReload(): void {
    forgetTabSecret();
    void disk.forgetReload().catch(() => undefined);
  }
  /** Lets this tab open the wallet again after a reload. Without it a reload only locks. */
  async function keepForReload({ id, raw }: OpenWallet, alone: boolean): Promise<void> {
    if (!raw) return;
    const by = newTabSecret();
    if (by) await disk.keepForReload(id, raw, by, alone).catch(forgetTabSecret);
    raw.fill(0);
  }

  /**
   * One account is open at a time: this replaces everything that belonged to another one. The wallet
   * is open at once; the promise ends when it would survive a reload.
   */
  function enter(wallet: OpenWallet, replaced = false): Promise<void> {
    const kept = keepForReload(wallet, replaced);
    open(wallet, Date.now());
    announce(wallet.id, replaced);
    followWallet(wallet);
    return kept;
  }
  function open(wallet: OpenWallet, lastActivity: number): void {
    const before = get().key && get().accountId;
    if (before && before !== wallet.id) clearPendingOffer();
    set({
      ...CLOSED,
      status: "UNLOCKED",
      vault: wallet.vault,
      receipts: wallet.vault.receipts,
      key: wallet.key,
      accountId: wallet.id,
      username: wallet.name,
      lockReason: null,
      lastActivity,
      failedAttempts: 0,
      cooldownUntil: null,
    });
  }
  const failed = (error: string) => {
    const failedAttempts = get().failedAttempts + 1;
    const wait = failedAttempts >= MAX_FAILED_ATTEMPTS;
    set(
      wait
        ? { failedAttempts: 0, cooldownUntil: Date.now() + LOCKOUT_COOLDOWN_MS }
        : { failedAttempts },
    );
    return { ok: false, error } as const;
  };

  return {
    status: "LOADING",
    ...NOBODY,
    persisted: null,
    lastActivity: 0,
    failedAttempts: 0,
    cooldownUntil: null,

    init: async () => {
      if (get().status !== "LOADING") return;
      // Another tab may change the account while this one reads: only the last answer counts.
      const read = ++reads;
      const isLast = () => read === reads && get().status === "LOADING";
      try {
        const [{ exists, active }, persisted, by] = await Promise.all([
          disk.readDevice(),
          navigator.storage?.persisted().catch(() => null) ?? null,
          readTabSecret(),
        ]);
        // Without a reload there is no secret, and the wallet starts locked.
        const again = by && (await disk.reopen(by).catch(() => null));
        if (!isLast()) return;
        if (by && !again) forgetTabSecret();
        if (again) {
          set({ persisted });
          open(again.wallet, again.lastActivity);
          followWallet(again.wallet);
        } else
          set({
            status: exists ? "LOCKED" : "NO_VAULT",
            accountId: active?.id ?? null,
            username: active?.username ?? null,
            persisted,
          });
      } catch {
        if (isLast()) set({ status: "UNAVAILABLE" });
      }
    },

    create: async (passphrase, username, mailboxes) => {
      const wallet =
        !mailboxes && isWalletSyncEnabled()
          ? await signUp(username, passphrase)
          : await disk.createVault(username, passphrase, mailboxes);
      const persisted = (await navigator.storage?.persist().catch(() => false)) ?? false;
      set({ persisted });
      await enter(wallet);
    },

    unlock: async (passphrase, username) => {
      const { cooldownUntil } = get();
      if (cooldownUntil && Date.now() < cooldownUntil)
        return { ok: false, error: "Too many wrong attempts. Wait 30 seconds before trying again." };
      const locked = get().username;
      if (locked && username && !disk.sameAccount(username, locked)) return failed(OTHER_ACCOUNT);
      const name = locked ?? username;
      if (!name) return failed(WRONG_ACCOUNT);
      try {
        await enter(await openWallet(name, passphrase));
        return { ok: true };
      } catch (e) {
        // The server was asked only because this browser does not have the wallet.
        if (e instanceof ApiError)
          return {
            ok: false,
            error:
              e.code === "NETWORK"
                ? "Connect to the internet to open your wallet here for the first time."
                : e.message,
          };
        const code = e instanceof VaultError ? e.code : null;
        if (code === "NO_WALLET") return failed(WRONG_ACCOUNT);
        if (code === "WRONG_PASSPHRASE") return failed(locked ? WRONG_PASSPHRASE : WRONG_ACCOUNT);
        if (code === "OTHER_WALLET")
          return {
            ok: false,
            error: "This browser has another wallet with this username. Open it with its own passphrase.",
          };
        if (code && code !== "IDB_UNAVAILABLE") return { ok: false, error: UNREADABLE };
        return { ok: false, error: "This browser blocks wallet storage. Use a normal browser window." };
      }
    },

    turnOnSync: async (username, passphrase) => {
      const { key, accountId, username: present } = get();
      if (!key || !accountId || !present) throw new VaultError("VAULT_LOCKED");
      const local = { id: accountId, key };
      const name = normalUsername(username);
      if (!name) return { ok: false, error: BAD_USERNAME };
      const taken = "This username is taken. Choose another one.";
      try {
        await disk.checkPassphraseOf(accountId, present, passphrase);
      } catch {
        return { ok: false, error: WRONG_PASSPHRASE };
      }
      try {
        if (!disk.sameAccount(name, present) && (await disk.findWallet(name))) return { ok: false, error: taken };
        const account = await uploadLocalWallet(local, name, passphrase);
        const replaced = disk.replaceWithSynced(local, name, account, account.remote).then((wallet) => {
          if (get().key === key) return enter(wallet, true);
          account.raw.fill(0);
          // Locked meanwhile: the name on the unlock page may be another one now.
          if (get().accountId === local.id && get().status === "LOCKED") set({ accountId: wallet.id, username: name });
        });
        replacing = replaced.catch(() => undefined);
        await replaced;
        return { ok: true };
      } catch (e) {
        if (e instanceof TooLargeError) return { ok: false, error: "This wallet is too large to sync." };
        if (e instanceof VaultError)
          return { ok: false, error: e.code === "WRONG_PASSPHRASE" || e.code === "OTHER_WALLET" ? taken : UNREADABLE };
        return { ok: false, error: messageOf(e) };
      }
    },

    changePassphrase: async (present, next) => {
      const { accountId, username, key } = get();
      if (!key || !accountId || !username) throw new VaultError("VAULT_LOCKED");
      try {
        const result = await changePassphrase({ id: accountId, name: username }, present, next);
        // The next page load asks for the new one.
        dropReload();
        return { ok: true, known: result === "CHANGED" };
      } catch (e) {
        if (e instanceof VaultError)
          return { ok: false, error: e.code === "WRONG_PASSPHRASE" ? "The current passphrase is wrong." : UNREADABLE };
        // It opened the copy here, but not the account.
        if (e instanceof ApiError && e.code === "INVALID_CREDENTIALS" && get().key === key)
          lockFor("PASSPHRASE_CHANGED");
        return { ok: false, error: messageOf(e) };
      }
    },

    lock: () => lockFor(null),

    signOut: async () => {
      clearPendingOffer();
      forgetTabSecret();
      followWallet(null);
      // Not LOCKED: that sends the open page to the unlock screen. The next wallet page reads the
      // device again and finds the locked wallets.
      set({ ...NOBODY, status: "LOADING" });
      // Asked for before the other tabs hear of it, so they read the device after it.
      const forgotten = disk.forgetActive();
      announce(null);
      endSession();
      await forgotten;
    },

    reset: async () => {
      forgetTabSecret();
      followWallet(null);
      await disk.removeWallet(get().accountId);
      clearPendingOffer();
      const { exists } = await disk.readDevice();
      set({ ...NOBODY, status: exists ? "LOCKED" : "NO_VAULT", failedAttempts: 0, cooldownUntil: null });
      announce(null);
      endSession();
    },

    deleteEverywhere: async (passphrase) => {
      const { accountId, username, key } = get();
      if (!key || !accountId || !username) throw new VaultError("VAULT_LOCKED");
      try {
        if ((await deleteRemote({ id: accountId, name: username }, passphrase)) === "UNKNOWN")
          return {
            ok: false,
            error:
              "The connection dropped, so we can't tell whether the copy on the server was deleted. Nothing on this device was deleted.",
          };
      } catch (e) {
        if (e instanceof VaultError)
          return { ok: false, error: e.code === "WRONG_PASSPHRASE" ? "The passphrase is wrong." : UNREADABLE };
        if (e instanceof ApiError && e.code === "INVALID_CREDENTIALS" && get().key === key)
          lockFor("PASSPHRASE_CHANGED");
        return { ok: false, error: messageOf(e) };
      }
      // Another account may have been opened meanwhile: that one stays.
      if (get().accountId === accountId) await get().reset();
      else await disk.removeWallet(accountId);
      return { ok: true };
    },

    addCredential: (credential, insteadOf) =>
      update((v) => ({
        ...remove(v, insteadOf ? [insteadOf] : []),
        credentials: [credential, ...v.credentials],
      })),
    removeCredential: (id) => update((v) => remove(v, [id])),
    addScan: async ({ type, fields }) => {
      const { maskNumbers } = await import("@proofpass/attest/browser");
      const card: ScannedCard = {
        id: crypto.randomUUID(),
        kind: "SCANNED_IMAGE",
        type,
        fields: fields
          .map(({ label, value }) => ({ label, value: maskNumbers(value.trim()).slice(0, 120) }))
          .filter(({ value }) => value),
        addedAt: new Date().toISOString(),
      };
      await update((v) => ({ ...v, scans: [card, ...v.scans] }));
    },
    setOriginal: (original) => set({ original }),
    removeScan: (id) => update((v) => remove(v, [id])),
    addOpenRequest: async (request) => {
      const { requestId } = request;
      const known = (v: VaultPlain) =>
        // It was closed here or on another device, and an id that was removed never comes back.
        Object.hasOwn(v.removed, requestId) || v.openRequests.some((r) => r.requestId === requestId);
      const { vault } = get();
      if (vault && known(vault)) return;
      await update((v) => {
        if (known(v)) return v;
        const open = v.openRequests.filter((r) => Date.parse(r.expiresAt) > Date.now());
        const kept = [request, ...open].slice(0, MAX_OPEN_REQUESTS);
        const gone = v.openRequests.filter((r) => !kept.includes(r)).map((r) => r.requestId);
        return { ...remove(v, gone), openRequests: kept };
      });
    },
    dropOpenRequest: async (requestId) => {
      if (!get().vault?.openRequests.some((r) => r.requestId === requestId)) return;
      await update((v) => remove(v, [requestId]));
    },
    // One receipt per request: a second one gets a new id and replaces the first on every device.
    finishRequest: (receipt) =>
      update((v) => {
        const old = v.receipts.filter((r) => r.requestId === receipt.requestId).map((r) => r.id);
        const rest = remove(v, [receipt.requestId, ...old]);
        const row = { ...receipt, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
        return { ...rest, receipts: [row, ...rest.receipts] };
      }),

    // The only place that uses a holder key. The key is imported as non-extractable, signs once
    // and is dropped (DV-31).
    present: async (credentialId, { disclose, audience, nonce }) => {
      const credential = get().vault?.credentials.find((c) => c.id === credentialId);
      if (!credential) throw new VaultError("VAULT_LOCKED");
      return createPresentation({
        credential: credential.sdJwt,
        disclose,
        holderPrivateJwk: credential.holderPrivateJwk,
        audience,
        nonce,
        now: Math.floor(Date.now() / 1000),
      });
    },

    removeReceipt: (id) => update((v) => remove(v, [id])),
    clearReceipts: () => update((v) => remove(v, v.receipts.map((r) => r.id))),
    showToast: (toastMessage) => set({ toastMessage }),
  };
});

const NO_CREDENTIALS: VaultCredential[] = [];
const NO_REQUESTS: OpenRequest[] = [];
const NO_SCANS: ScannedCard[] = [];
export const useCredentials = () => useWalletStore((s) => s.vault?.credentials ?? NO_CREDENTIALS);
export const useOpenRequests = () => useWalletStore((s) => s.vault?.openRequests ?? NO_REQUESTS);

export const useScans = () => useWalletStore((s) => s.vault?.scans ?? NO_SCANS);

/** Another tab opened another account, or signed out: this one forgets its own and reads the device. */
function startAccountChannel(): void {
  accountChannel = new BroadcastChannel("proofpass-wallet");
  accountChannel.onmessage = ({ data }: MessageEvent<AccountNews>) => {
    const { accountId, init } = useWalletStore.getState();
    if (!data.replaced && data.accountId !== null && data.accountId === accountId) return;
    clearPendingOffer();
    followWallet(null);
    useWalletStore.setState({ ...NOBODY, status: "LOADING" });
    void init();
  };
}

/** Locks after 5 idle minutes or 5 minutes in a hidden tab, on whichever page the user is. */
function startAutoLock(): void {
  let noted = "";
  /** For the next load of this page (DV-81). At most 5 seconds late, so it can only lock earlier. */
  const note = async () => {
    const { status, lastActivity } = useWalletStore.getState();
    const now = `${lastActivity}.${hasSession()}`;
    if (status !== "UNLOCKED" || now === noted) return;
    noted = now;
    const by = await readTabSecret();
    if (by) await disk.noteActivity(by.tab, lastActivity, hasSession());
  };
  const check = () => {
    const { status, lastActivity, hiddenSince, lock } = useWalletStore.getState();
    if (status !== "UNLOCKED") return;
    const now = Date.now();
    if (now - lastActivity >= AUTO_LOCK_IDLE_MS) lock();
    else if (hiddenSince !== null && now - hiddenSince >= AUTO_LOCK_HIDDEN_MS) lock();
  };
  const touch = () => {
    check();
    useWalletStore.setState({ lastActivity: Date.now() });
  };
  window.setInterval(() => {
    check();
    void note().catch(() => undefined);
  }, 5_000);
  window.addEventListener("pointerdown", touch, { passive: true, capture: true });
  window.addEventListener("keydown", touch, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => {
    check();
    useWalletStore.setState({ hiddenSince: document.hidden ? Date.now() : null });
  });
}
if (typeof window !== "undefined") {
  startAutoLock();
  startAccountChannel();
}
