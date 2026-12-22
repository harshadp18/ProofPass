/**
 * Sites the extension supports (SPEC §8.2.6, §9.29.1), shared by the platform and the extension.
 * The policy comes from this list, never from the caller. The second site is added with F-30 (M5):
 * { adapterId: 'sula', origin: 'https://sulavineyards.com', policyId: 'age-over-21', claim: 'ageOver21' }
 */
export const EXT_SITES = [
  {
    adapterId: 'unsobered',
    origin: 'https://unsobered.com',
    policyId: 'age-over-21',
    claim: 'ageOver21',
  },
] as const;
/** Domain of the platform's own verifier row. `.invalid` can never be registered or verified. */
export const EXTENSION_VERIFIER_DOMAIN = 'extension.proofpass.invalid';

export type ExtSite = (typeof EXT_SITES)[number];

/** The row matching both values exactly, or undefined (→ `EXT_SITE_NOT_ALLOWED`). */
export const findExtSite = (adapterId: string, siteOrigin: string): ExtSite | undefined =>
  EXT_SITES.find((s) => s.adapterId === adapterId && s.origin === siteOrigin);
