"use client";

import { create } from "zustand";
import { MOCK_API_KEYS, MOCK_ISSUERS, MOCK_VERIFIERS } from "./mocks";
import type {
  ApiKeyRecord,
  IssuerKind,
  IssuerRecord,
  PolicyId,
  VerifierAccount,
} from "./types";

const DOMAIN_VERIFIED_SESSION_KEY = "pp_verifier_domain_verified";

export function readDomainVerifiedSession(): boolean {
  if (typeof window === "undefined") return false;
  return window.sessionStorage.getItem(DOMAIN_VERIFIED_SESSION_KEY) === "1";
}

export function writeDomainVerifiedSession(value: boolean): void {
  if (typeof window === "undefined") return;
  if (value) window.sessionStorage.setItem(DOMAIN_VERIFIED_SESSION_KEY, "1");
  else window.sessionStorage.removeItem(DOMAIN_VERIFIED_SESSION_KEY);
}

export interface PortalStoreState {
  verifierSignedIn: boolean;
  verifierEmail: string;
  verifierOrgName: string;
  verifierDomain: string;
  verifierDomainVerified: boolean;
  adminSignedIn: boolean;
  adminEmail: string;
  verifiers: VerifierAccount[];
  issuers: IssuerRecord[];
  apiKeys: ApiKeyRecord[];

  signInVerifier: (email: string, orgName?: string, domain?: string) => void;
  signOutVerifier: () => void;
  hydrateDomainVerified: () => void;
  markDomainVerified: () => void;
  signInAdmin: (email: string) => void;
  signOutAdmin: () => void;
  approveVerifier: (id: string) => void;
  suspendVerifier: (id: string) => void;
  toggleIssuerState: (id: string) => void;
  registerIssuer: (payload: {
    name: string;
    origin: string;
    kind: IssuerKind;
    kid: string;
    controller: string;
  }) => IssuerRecord;
  createApiKey: (name: string, allowedPolicies: PolicyId[]) => {
    record: ApiKeyRecord;
    secretOnce: string;
  };
  revokeApiKey: (id: string) => void;
}

export const usePortalStore = create<PortalStoreState>((set, get) => ({
  verifierSignedIn: true,
  verifierEmail: "ops@acme-careers.example",
  verifierOrgName: "Acme Internships",
  verifierDomain: "acme-careers.example",
  verifierDomainVerified: false,
  adminSignedIn: true,
  adminEmail: "admin@proofpass.example",
  verifiers: MOCK_VERIFIERS,
  issuers: MOCK_ISSUERS,
  apiKeys: MOCK_API_KEYS,

  signInVerifier: (email, orgName, domain) =>
    set({
      verifierSignedIn: true,
      verifierEmail: email,
      verifierOrgName: orgName ?? get().verifierOrgName,
      verifierDomain: domain ?? get().verifierDomain,
    }),

  signOutVerifier: () => set({ verifierSignedIn: false }),

  hydrateDomainVerified: () => {
    set({ verifierDomainVerified: readDomainVerifiedSession() });
  },

  markDomainVerified: () => {
    writeDomainVerifiedSession(true);
    set({ verifierDomainVerified: true });
  },

  signInAdmin: (email) => set({ adminSignedIn: true, adminEmail: email }),
  signOutAdmin: () => set({ adminSignedIn: false }),

  approveVerifier: (id) =>
    set({
      verifiers: get().verifiers.map((v) =>
        v.id === id ? { ...v, state: "ACTIVE" } : v,
      ),
    }),

  suspendVerifier: (id) =>
    set({
      verifiers: get().verifiers.map((v) =>
        v.id === id ? { ...v, state: "SUSPENDED" } : v,
      ),
    }),

  toggleIssuerState: (id) =>
    set({
      issuers: get().issuers.map((iss) =>
        iss.id === id
          ? { ...iss, state: iss.state === "ACTIVE" ? "SUSPENDED" : "ACTIVE" }
          : iss,
      ),
    }),

  registerIssuer: ({ name, origin, kind, kid, controller }) => {
    const randomHex = Array.from(crypto.getRandomValues(new Uint8Array(6)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const record: IssuerRecord = {
      id: `iss-${randomHex.slice(0, 8)}`,
      name,
      origin,
      kind,
      state: "ACTIVE",
      controller,
      kid,
      txHash: `0x${randomHex}${"0".repeat(48)}${randomHex.slice(0, 4)}`,
      registeredAt: new Date().toISOString(),
    };
    set({ issuers: [record, ...get().issuers] });
    return record;
  },

  createApiKey: (name, allowedPolicies) => {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const prefix = `pp_sk_live_${token.slice(0, 4)}`;
    const secretOnce = `${prefix}${token.slice(4)}`;
    const record: ApiKeyRecord = {
      id: `key-${token.slice(0, 8)}`,
      name,
      prefix,
      allowedPolicies,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revoked: false,
    };
    set({ apiKeys: [record, ...get().apiKeys] });
    return { record, secretOnce };
  },

  revokeApiKey: (id) =>
    set({
      apiKeys: get().apiKeys.map((k) => (k.id === id ? { ...k, revoked: true } : k)),
    }),
}));
