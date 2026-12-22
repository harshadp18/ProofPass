/** Tier 2 screens stay in the build; their links show only with this flag (SPEC D-35, V-16). */
export const isTier2Enabled = (): boolean => process.env.NEXT_PUBLIC_TIER2_ENABLED === "true";

/** The API key screen gets its API in Phase 5 (F-25); until then it would show sample data. */
export const isApiKeysEnabled = (): boolean => false;
