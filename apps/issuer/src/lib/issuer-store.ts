"use client";

import { create } from "zustand";
import {
  INITIAL_ISSUER_RECORDS,
  ISSUER_CONFIGS,
  resolveIssuerKind,
} from "./issuer-config";
import type {
  IssuerCredentialRecord,
  IssuerCredentialState,
  IssuerKind,
} from "./issuer-config";

interface IssuerStoreState {
  kind: IssuerKind;
  signedIn: boolean;
  records: IssuerCredentialRecord[];
  setKind: (kind: IssuerKind) => void;
  signIn: () => void;
  signOut: () => void;
  updateState: (id: string, next: IssuerCredentialState, anchorTx?: string) => void;
  addRecord: (record: IssuerCredentialRecord) => void;
}

export const useIssuerStore = create<IssuerStoreState>((set, get) => ({
  kind: resolveIssuerKind(),
  signedIn: true,
  records: INITIAL_ISSUER_RECORDS,

  setKind: (kind) => set({ kind }),
  signIn: () => set({ signedIn: true }),
  signOut: () => set({ signedIn: false }),

  updateState: (id, next, anchorTx) =>
    set({
      records: get().records.map((r) =>
        r.id === id
          ? {
              ...r,
              state: next,
              anchorTx: anchorTx ?? r.anchorTx,
              offerStatus:
                next === "REVOKED"
                  ? "Revoked on Base Sepolia"
                  : next === "SUSPENDED"
                    ? "Suspended on Base Sepolia"
                    : "Active",
            }
          : r,
      ),
    }),

  addRecord: (record) => set({ records: [record, ...get().records] }),
}));

export function getIssuerConfig(kind: IssuerKind) {
  return ISSUER_CONFIGS[kind];
}
