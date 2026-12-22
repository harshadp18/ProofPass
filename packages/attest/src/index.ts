// Server-only document verification (SPEC §5.14).
export * from './verdict';
export * from './trust/anchors';
export * from './trust/uidai';
export * from './trust/cca';
export * from './trust/pdf-roots';
export * from './trust/signers';
export * from './aadhaar/index';
export type { AadhaarClaims } from './aadhaar/claims';
export * from './marksheet/index';
export type { MarksheetClaims } from './marksheet/claims';
