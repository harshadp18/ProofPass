// Server-only document verification (SPEC §5.14). The PDF verifier is built in Phase 7.
export * from './verdict';
export * from './trust/anchors';
export * from './trust/uidai';
export * from './aadhaar/index';
export type { AadhaarClaims } from './aadhaar/claims';
