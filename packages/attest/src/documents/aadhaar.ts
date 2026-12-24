/**
 * An Aadhaar PDF is only recognised here, never read: the Secure QR code has its own tab, with its own
 * consent text, and this flow uses no birth date (DV-70).
 */
import { normaliseName } from '../trust/signers';
import { typeOf } from './generic';

const AUTHORITY = /\bunique identification authority of india\b|\bUIDAI\b/i;
/** Masked or not. It only shows what the document is. */
const NUMBER = /(?<![\dX*])(?:[X*]{4}|\d{4})[ -]?(?:[X*]{4}|\d{4})[ -]?\d{4}(?![\dX*])/i;
const SIGNERS = ['UNIQUE IDENTIFICATION AUTHORITY OF INDIA', 'UIDAI'];

export const isAadhaarSigner = (organisation: string): boolean =>
  SIGNERS.includes(normaliseName(organisation));

export const isAadhaar = (lines: readonly string[]): boolean =>
  typeOf(lines) === 'Aadhaar' ||
  (lines.some((l) => AUTHORITY.test(l)) && lines.some((l) => NUMBER.test(l)));
