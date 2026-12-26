/** Tier 2 screens stay in the build; their links show only with this flag (SPEC D-35, V-16). */
export const isTier2Enabled = (): boolean => process.env.NEXT_PUBLIC_TIER2_ENABLED === "true";
/** Encrypted copies of wallets with a username on the server (DV-80). */
export const isWalletSyncEnabled = (): boolean =>
  process.env.NEXT_PUBLIC_WALLET_SYNC_ENABLED === "true";
