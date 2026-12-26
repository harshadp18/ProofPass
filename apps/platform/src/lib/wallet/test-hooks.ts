/**
 * Test hook of the wallet (SPEC §4.3 rule 7). It exists only in E2E runs: the flag is fixed at build
 * time, and env.ts refuses to start with it on Vercel.
 */
import { useInboxStore } from "./inbox";
import { sendProof } from "./present";
import { useWalletStore } from "./store";
import { useSyncStore } from "./sync";

const hooks = { wallet: useWalletStore, sync: useSyncStore, inbox: useInboxStore, sendProof };
export type WalletTestHooks = typeof hooks;

if (process.env.NEXT_PUBLIC_E2E_HOOKS === "true" && typeof window !== "undefined")
  Object.assign(window, { proofpassTest: hooks });
