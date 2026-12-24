"use client";

/** Wallet state (SPEC §9.4). The key and the decrypted vault live only here, in memory. */
import { createPresentation } from "@proofpass/core";
import { create } from "zustand";
import {
  AUTO_LOCK_HIDDEN_MS,
  AUTO_LOCK_IDLE_MS,
  LOCKOUT_COOLDOWN_MS,
  MAX_FAILED_ATTEMPTS,
} from "@/lib/store-constants";
import { clearPendingOffer } from "./links";
import * as disk from "./vault";
import {
  VaultError,
  type OpenRequest,
  type Receipt,
  type ScannedCard,
  type VaultCredential,
  type VaultPlain,
} from "./vault";

const MAX_OPEN_REQUESTS = 20;
const WRONG_PASSPHRASE = "Wrong passphrase, or the wallet data has been changed.";

export type WalletStatus = "LOADING" | "UNAVAILABLE" | "NO_VAULT" | "LOCKED" | "UNLOCKED";

interface WalletState {
  status: WalletStatus;
  vault: VaultPlain | null;
  key: CryptoKey | null;
  /** Did the browser promise to keep the data (`navigator.storage.persist`)? */
  persisted: boolean | null;
  lastActivity: number;
  hiddenSince: number | null;
  username: string | null;
  receipts: Receipt[];
  failedAttempts: number;
  cooldownUntil: number | null;
  toastMessage: string | null;

  init: () => Promise<void>;
  /** `mailboxes` come with a wallet account (DV-52). */
  create: (passphrase: string, username: string, mailboxes?: Record<string, string>) => Promise<void>;
  unlock: (passphrase: string, username: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  lock: () => void;
  /** Forgets the key and everything decrypted, in every tab. The encrypted wallet stays on the device. */
  signOut: () => void;
  reset: () => Promise<void>;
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

const LOCKED = {
  status: "LOCKED",
  vault: null,
  key: null,
  hiddenSince: null,
  original: null,
} as const;

let signOutChannel: BroadcastChannel | null = null;

export const useWalletStore = create<WalletState>((set, get) => {
  /** Changes the stored vault; the wallet locks when its data can no longer be opened. */
  async function update(change: (vault: VaultPlain) => VaultPlain): Promise<void> {
    const { key } = get();
    if (!key) throw new VaultError("VAULT_LOCKED");
    try {
      const vault = await disk.updateVault(key, change);
      if (get().key === key) set({ vault });
    } catch (e) {
      if (e instanceof VaultError && e.code === "WRONG_PASSPHRASE") get().lock();
      throw e;
    }
  }
  const opened = ({ vault, key }: disk.OpenVault) =>
    ({
      status: "UNLOCKED",
      vault,
      key,
      lastActivity: Date.now(),
      hiddenSince: null,
      failedAttempts: 0,
      cooldownUntil: null,
    }) as const;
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
    vault: null,
    key: null,
    persisted: null,
    lastActivity: 0,
    hiddenSince: null,
    username: null,
    receipts: [],
    failedAttempts: 0,
    cooldownUntil: null,
    toastMessage: null,
    original: null,

    init: async () => {
      if (get().status !== "LOADING") return;
      try {
        const exists = await disk.vaultExists();
        const [username, receipts, persisted] = await Promise.all([
          disk.readUsername(),
          disk.listReceipts(),
          navigator.storage?.persisted().catch(() => null) ?? null,
        ]);
        if (get().status === "LOADING")
          set({ status: exists ? "LOCKED" : "NO_VAULT", username, receipts, persisted });
      } catch {
        set({ status: "UNAVAILABLE" });
      }
    },

    create: async (passphrase, username, mailboxes) => {
      const wallet = await disk.createVault(passphrase, mailboxes);
      await disk.saveUsername(username);
      const persisted = (await navigator.storage?.persist().catch(() => false)) ?? false;
      set({ ...opened(wallet), username, persisted, receipts: [] });
    },

    unlock: async (passphrase, username) => {
      const { cooldownUntil } = get();
      if (cooldownUntil && Date.now() < cooldownUntil)
        return { ok: false, error: "Too many wrong attempts. Wait 30 seconds before trying again." };
      const expected = get().username;
      if (expected && username && username.toLowerCase() !== expected.toLowerCase())
        return failed("Incorrect username or passphrase. Try again.");
      try {
        const wallet = await disk.openVault(passphrase);
        set({ ...opened(wallet), receipts: await disk.listReceipts() });
        return { ok: true };
      } catch (e) {
        if (e instanceof VaultError && e.code === "WRONG_PASSPHRASE") return failed(WRONG_PASSPHRASE);
        return { ok: false, error: "This browser blocks wallet storage. Use a normal browser window." };
      }
    },

    lock: () => {
      if (get().status === "UNLOCKED") set(LOCKED);
    },

    signOut: () => {
      clearPendingOffer();
      // Not LOCKED: that sends the open page to the unlock screen. The next wallet page reads the
      // device again and finds the locked wallet.
      set({ ...LOCKED, status: "LOADING", receipts: [], toastMessage: null });
      signOutChannel?.postMessage("signed-out");
    },

    reset: async () => {
      await disk.deleteWallet();
      clearPendingOffer();
      set({
        ...LOCKED,
        status: "NO_VAULT",
        username: null,
        receipts: [],
        failedAttempts: 0,
        cooldownUntil: null,
      });
    },

    addCredential: (credential, insteadOf) =>
      update((v) => ({
        ...v,
        credentials: [credential, ...v.credentials],
        scans: v.scans.filter((s) => s.id !== insteadOf),
      })),
    removeCredential: (id) =>
      update((v) => ({ ...v, credentials: v.credentials.filter((c) => c.id !== id) })),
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
    removeScan: (id) => update((v) => ({ ...v, scans: v.scans.filter((s) => s.id !== id) })),
    addOpenRequest: async (request) => {
      if (get().vault?.openRequests.some((r) => r.requestId === request.requestId)) return;
      await update((v) => ({
        ...v,
        openRequests: [
          request,
          ...v.openRequests.filter((r) => Date.parse(r.expiresAt) > Date.now()),
        ].slice(0, MAX_OPEN_REQUESTS),
      }));
    },
    dropOpenRequest: async (requestId) => {
      if (!get().vault?.openRequests.some((r) => r.requestId === requestId)) return;
      await update((v) => ({
        ...v,
        openRequests: v.openRequests.filter((r) => r.requestId !== requestId),
      }));
    },
    finishRequest: async (receipt) => {
      await disk.saveReceipt(receipt);
      set({ receipts: await disk.listReceipts() });
      await get().dropOpenRequest(receipt.requestId);
    },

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

    removeReceipt: async (id) => {
      await disk.deleteReceipt(id);
      set({ receipts: await disk.listReceipts() });
    },
    clearReceipts: async () => {
      await disk.clearReceipts();
      set({ receipts: [] });
    },
    showToast: (toastMessage) => set({ toastMessage }),
  };
});

const NO_CREDENTIALS: VaultCredential[] = [];
const NO_REQUESTS: OpenRequest[] = [];
const NO_SCANS: ScannedCard[] = [];
export const useCredentials = () => useWalletStore((s) => s.vault?.credentials ?? NO_CREDENTIALS);
export const useOpenRequests = () => useWalletStore((s) => s.vault?.openRequests ?? NO_REQUESTS);

export const useScans = () => useWalletStore((s) => s.vault?.scans ?? NO_SCANS);

/** Signing out in one tab locks the wallet in the others. */
function startSignOutChannel(): void {
  signOutChannel = new BroadcastChannel("proofpass-wallet");
  signOutChannel.onmessage = () => useWalletStore.getState().lock();
}

/** Locks after 5 idle minutes or 60 seconds in a hidden tab, on whichever page the user is. */
function startAutoLock(): void {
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
  window.setInterval(check, 5_000);
  window.addEventListener("pointerdown", touch, { passive: true, capture: true });
  window.addEventListener("keydown", touch, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => {
    check();
    useWalletStore.setState({ hiddenSince: document.hidden ? Date.now() : null });
  });
}
if (typeof window !== "undefined") {
  startAutoLock();
  startSignOutChannel();
}
