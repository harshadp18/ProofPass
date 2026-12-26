"use client";

import { create } from "zustand";
import { computeInboxCount, generateMailboxSecret, mergeDirectOffers } from "./inbox";
import { getMockDirectOffers, getMockOpenRequests, MOCK_CREDENTIALS, MOCK_RECEIPTS } from "./mocks";
import { PendingOfferSessionSchema } from "./types";
import type {
  DirectOffer,
  OpenRequest,
  PendingOfferSession,
  Receipt,
  StoredCredential,
  VaultPlain,
} from "./types";
import {
  clearAllReceipts,
  createVault,
  deleteReceipt,
  hasVault,
  listReceipts,
  readProfileUsername,
  resetVault,
  saveProfileUsername,
  saveReceipt,
  saveVault,
  unlockVault,
} from "./vault";

export const PENDING_OFFER_SESSION_KEY = "pp_pending_offer";
export const AUTO_LOCK_IDLE_MS = 5 * 60 * 1000;
export const AUTO_LOCK_HIDDEN_MS = 5 * 60 * 1000;
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_COOLDOWN_MS = 30 * 1000;

export function savePendingOffer(offer: PendingOfferSession): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(PENDING_OFFER_SESSION_KEY, JSON.stringify(offer));
}

export function readPendingOffer(): PendingOfferSession | null {
  if (typeof window === "undefined") return null;
  const raw = window.sessionStorage.getItem(PENDING_OFFER_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = PendingOfferSessionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function clearPendingOffer(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(PENDING_OFFER_SESSION_KEY);
}

export interface WalletStoreState {
  initialized: boolean;
  vaultExists: boolean;
  unlocked: boolean;
  username: string | null;
  // Passphrase is kept strictly in memory while unlocked and wiped immediately on lock()
  activePassphrase: string | null;
  credentials: StoredCredential[];
  mailboxes: Record<string, string>;
  openRequests: OpenRequest[];
  directOffers: DirectOffer[];
  receipts: Receipt[];
  inboxCount: number;
  failedAttempts: number;
  cooldownUntil: number | null;
  lastActiveAt: number;
  hiddenSince: number | null;
  toastMessage: string | null;

  hydrate: () => Promise<void>;
  setupWallet: (passphrase: string, username: string, seedDemoData?: boolean) => Promise<void>;
  unlock: (passphrase: string, username?: string) => Promise<{ ok: boolean; error?: string }>;
  lock: () => void;
  resetAll: () => Promise<void>;
  touchActivity: () => void;
  setHiddenState: (hidden: boolean) => void;
  checkAutoLock: () => boolean;
  addCredential: (credential: StoredCredential, linkIssuerOrigin?: string) => Promise<void>;
  removeCredential: (id: string) => Promise<void>;
  addOpenRequest: (req: OpenRequest) => Promise<void>;
  removeOpenRequest: (requestId: string) => Promise<void>;
  consumeDirectOffer: (offerId: string) => void;
  setInboxScenario: (scenario: "INBOX" | "INBOX_EMPTY") => void;
  addReceipt: (receipt: Receipt) => Promise<void>;
  removeReceipt: (id: string) => Promise<void>;
  clearReceipts: () => Promise<void>;
  showToast: (message: string | null) => void;
}

function toVaultPlain(state: WalletStoreState): VaultPlain {
  return {
    v: 2,
    username: state.username ?? undefined,
    mailboxes: state.mailboxes,
    openRequests: state.openRequests,
    credentials: state.credentials,
  };
}

export const useWalletStore = create<WalletStoreState>((set, get) => ({
  initialized: false,
  vaultExists: false,
  unlocked: false,
  username: null,
  activePassphrase: null,
  credentials: [],
  mailboxes: {},
  openRequests: [],
  directOffers: [],
  receipts: [],
  inboxCount: 0,
  failedAttempts: 0,
  cooldownUntil: null,
  lastActiveAt: Date.now(),
  hiddenSince: null,
  toastMessage: null,

  hydrate: async () => {
    const exists = await hasVault();
    const receipts = await listReceipts();
    const savedUsername = exists ? await readProfileUsername() : null;
    set({
      initialized: true,
      vaultExists: exists,
      username: savedUsername,
      receipts: receipts.length > 0 ? receipts : exists ? receipts : [],
    });
  },

  setupWallet: async (passphrase: string, username: string, seedDemoData = true) => {
    const cleanUsername = username.trim();
    const credentials = seedDemoData ? MOCK_CREDENTIALS : [];
    const openRequests = seedDemoData ? getMockOpenRequests() : [];
    const directOffers = seedDemoData ? getMockDirectOffers() : [];
    const mailboxes: Record<string, string> = seedDemoData
      ? {
          "demo-college.example": generateMailboxSecret(),
          "demo-corp.example": generateMailboxSecret(),
          "demo-builders.example": generateMailboxSecret(),
        }
      : {};

    const plain: VaultPlain = {
      v: 2,
      username: cleanUsername || undefined,
      mailboxes,
      openRequests,
      credentials,
    };

    await createVault(passphrase, plain);
    if (cleanUsername) {
      await saveProfileUsername(cleanUsername);
    }

    if (seedDemoData) {
      for (const r of MOCK_RECEIPTS) {
        await saveReceipt(r);
      }
    }

    const receipts = seedDemoData ? [...MOCK_RECEIPTS] : [];

    set({
      initialized: true,
      vaultExists: true,
      unlocked: true,
      username: cleanUsername || null,
      activePassphrase: passphrase,
      credentials,
      mailboxes,
      openRequests,
      directOffers,
      receipts,
      inboxCount: computeInboxCount(directOffers, openRequests),
      failedAttempts: 0,
      cooldownUntil: null,
      lastActiveAt: Date.now(),
      hiddenSince: null,
    });
  },

  unlock: async (passphrase: string, usernameInput?: string) => {
    const now = Date.now();
    const cooldown = get().cooldownUntil;
    if (cooldown && now < cooldown) {
      const waitSec = Math.ceil((cooldown - now) / 1000);
      return { ok: false, error: `Too many wrong attempts. Try again in ${waitSec} s.` };
    }

    const expectedUsername = get().username ?? (await readProfileUsername());
    const providedUsername = usernameInput?.trim();
    if (
      expectedUsername &&
      providedUsername &&
      providedUsername.toLowerCase() !== expectedUsername.toLowerCase()
    ) {
      const attempts = get().failedAttempts + 1;
      if (attempts >= MAX_FAILED_ATTEMPTS) {
        const until = Date.now() + LOCKOUT_COOLDOWN_MS;
        set({ failedAttempts: attempts, cooldownUntil: until });
        return {
          ok: false,
          error: "Too many wrong attempts. Wait 30 seconds before trying again.",
        };
      }
      set({ failedAttempts: attempts });
      return { ok: false, error: "Incorrect username or passphrase. Try again." };
    }

    try {
      const plain = await unlockVault(passphrase);
      const resolvedUsername = plain.username ?? expectedUsername ?? providedUsername ?? null;
      if (resolvedUsername && !expectedUsername) {
        await saveProfileUsername(resolvedUsername);
      }
      const receipts = await listReceipts();
      const offers =
        Object.keys(plain.mailboxes).length > 0
          ? mergeDirectOffers(get().directOffers, getMockDirectOffers())
          : get().directOffers;

      set({
        unlocked: true,
        vaultExists: true,
        username: resolvedUsername,
        activePassphrase: passphrase,
        credentials: plain.credentials,
        mailboxes: plain.mailboxes,
        openRequests: plain.openRequests,
        directOffers: offers,
        receipts,
        inboxCount: computeInboxCount(offers, plain.openRequests),
        failedAttempts: 0,
        cooldownUntil: null,
        lastActiveAt: Date.now(),
        hiddenSince: null,
      });
      return { ok: true };
    } catch {
      const attempts = get().failedAttempts + 1;
      if (attempts >= MAX_FAILED_ATTEMPTS) {
        const until = Date.now() + LOCKOUT_COOLDOWN_MS;
        set({ failedAttempts: attempts, cooldownUntil: until });
        return {
          ok: false,
          error: "Too many wrong attempts. Wait 30 seconds before trying again.",
        };
      }
      set({ failedAttempts: attempts });
      return { ok: false, error: "Incorrect username or passphrase. Try again." };
    }
  },

  lock: () => {
    set({
      unlocked: false,
      activePassphrase: null,
      credentials: [],
      mailboxes: {},
      openRequests: [],
      directOffers: [],
      inboxCount: 0,
      hiddenSince: null,
    });
  },

  resetAll: async () => {
    await resetVault();
    clearPendingOffer();
    set({
      vaultExists: false,
      unlocked: false,
      username: null,
      activePassphrase: null,
      credentials: [],
      mailboxes: {},
      openRequests: [],
      directOffers: [],
      receipts: [],
      inboxCount: 0,
      failedAttempts: 0,
      cooldownUntil: null,
      hiddenSince: null,
    });
  },

  touchActivity: () => {
    set({ lastActiveAt: Date.now() });
  },

  setHiddenState: (hidden: boolean) => {
    if (hidden) {
      set({ hiddenSince: Date.now() });
    } else {
      const since = get().hiddenSince;
      if (since && Date.now() - since >= AUTO_LOCK_HIDDEN_MS && get().unlocked) {
        get().lock();
      } else {
        set({ hiddenSince: null, lastActiveAt: Date.now() });
      }
    }
  },

  checkAutoLock: () => {
    const state = get();
    if (!state.unlocked) return false;
    const now = Date.now();
    if (now - state.lastActiveAt >= AUTO_LOCK_IDLE_MS) {
      state.lock();
      return true;
    }
    if (state.hiddenSince && now - state.hiddenSince >= AUTO_LOCK_HIDDEN_MS) {
      state.lock();
      return true;
    }
    return false;
  },

  addCredential: async (credential: StoredCredential, linkIssuerOrigin?: string) => {
    const state = get();
    const nextCreds = [
      credential,
      ...state.credentials.filter((c) => c.id !== credential.id),
    ];
    const nextMailboxes = { ...state.mailboxes };
    if (linkIssuerOrigin && !nextMailboxes[linkIssuerOrigin]) {
      nextMailboxes[linkIssuerOrigin] = generateMailboxSecret();
    }
    set({ credentials: nextCreds, mailboxes: nextMailboxes });
    if (state.activePassphrase) {
      await saveVault(
        {
          v: 2,
          mailboxes: nextMailboxes,
          openRequests: state.openRequests,
          credentials: nextCreds,
        },
        state.activePassphrase,
      );
    }
  },

  removeCredential: async (id: string) => {
    const state = get();
    const nextCreds = state.credentials.filter((c) => c.id !== id);
    set({ credentials: nextCreds });
    if (state.activePassphrase) {
      await saveVault(
        { ...toVaultPlain(state), credentials: nextCreds },
        state.activePassphrase,
      );
    }
  },

  addOpenRequest: async (req: OpenRequest) => {
    const state = get();
    const nextRequests = [
      req,
      ...state.openRequests.filter((r) => r.requestId !== req.requestId),
    ];
    set({
      openRequests: nextRequests,
      inboxCount: computeInboxCount(state.directOffers, nextRequests),
    });
    if (state.activePassphrase) {
      await saveVault(
        { ...toVaultPlain(state), openRequests: nextRequests },
        state.activePassphrase,
      );
    }
  },

  removeOpenRequest: async (requestId: string) => {
    const state = get();
    const nextRequests = state.openRequests.filter((r) => r.requestId !== requestId);
    set({
      openRequests: nextRequests,
      inboxCount: computeInboxCount(state.directOffers, nextRequests),
    });
    if (state.activePassphrase) {
      await saveVault(
        { ...toVaultPlain(state), openRequests: nextRequests },
        state.activePassphrase,
      );
    }
  },

  consumeDirectOffer: (offerId: string) => {
    const state = get();
    const nextOffers = state.directOffers.filter((o) => o.id !== offerId && o.directId !== offerId);
    set({
      directOffers: nextOffers,
      inboxCount: computeInboxCount(nextOffers, state.openRequests),
    });
  },

  setInboxScenario: (scenario: "INBOX" | "INBOX_EMPTY") => {
    if (scenario === "INBOX_EMPTY") {
      set({ directOffers: [], openRequests: [], inboxCount: 0 });
    } else {
      const offers = getMockDirectOffers();
      const requests = getMockOpenRequests();
      set({
        directOffers: offers,
        openRequests: requests,
        inboxCount: computeInboxCount(offers, requests),
      });
    }
  },

  addReceipt: async (receipt: Receipt) => {
    await saveReceipt(receipt);
    const next = [receipt, ...get().receipts.filter((r) => r.id !== receipt.id)];
    set({ receipts: next });
  },

  removeReceipt: async (id: string) => {
    await deleteReceipt(id);
    set({ receipts: get().receipts.filter((r) => r.id !== id) });
  },

  clearReceipts: async () => {
    await clearAllReceipts();
    set({ receipts: [] });
  },

  showToast: (message: string | null) => set({ toastMessage: message }),
}));
