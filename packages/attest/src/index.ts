// Server-only document verification (SPEC §5.14).
export * from './verdict';
export * from './trust/anchors';
export * from './trust/uidai';
export * from './trust/cca';
export * from './trust/pdf-roots';
export * from './trust/signers';
export * from './aadhaar/index';
export type { AadhaarClaims } from './aadhaar/claims';
export * from './documents/index';
export { isPdf } from './marksheet/pdf-file';
export { signerFacts, type SignerFacts } from './documents/signer-facts';
export type { DocumentVct, ReadDocument } from './documents/document';
export * from './signed-qr';
export type { MarksheetClaims } from './marksheet/claims';
export * from './trust/qr-issuers';
