/**
 * What a paper is and what it says, from its text alone. The bridge calls this after the signature, the
 * chain and the signer are checked. The wallet uses `paperOf` before a file is sent, only to show the
 * right consent text and to keep an Aadhaar PDF on the device (DV-74). Nothing here needs a server.
 */
import { VCT } from '@proofpass/core';
import { toMarksheetClaims } from '../marksheet/claims';
import { demoBoard } from '../marksheet/profiles/demo-board';
import { digilockerHsc } from '../marksheet/profiles/digilocker-hsc';
import type { Profile } from '../marksheet/profiles/profile';
import { linesOfRows, type PageText } from '../marksheet/rows';
import { readDegree } from './degree';
import type { ReadDocument } from './document';
import { typeOf } from './generic';
import { readLicence } from './licence';
import { examOf, readMarksheet } from './marksheet';
import { readStateBoard } from './state-board';

/** Compared with what a signer may issue. */
export type FactsKind = 'CLASS_10' | 'CLASS_12' | 'DEGREE' | 'OTHER';
export interface Facts {
  kind: FactsKind;
  document: ReadDocument;
}

/** The exact layouts, written from a real file (TA-13) or from our own test files. */
const PROFILES: readonly Profile[] = [demoBoard, digilockerHsc];

/**
 * From an exact layout in the order of the file, or else by the places on the page: first the papers of a
 * State Board, then the reader that finds all its values. `signerId`: `null` when nobody is known yet.
 */
export function factsOf(
  signerId: string | null,
  { raw: text, rows }: PageText,
  lines: readonly string[],
  at: Date,
): Facts | null {
  const profile = PROFILES.find(
    (p) => (signerId === null || p.signerIds.includes(signerId)) && p.matches(text),
  );
  const raw = profile?.extract(text);
  const claims = raw && toMarksheetClaims(raw);
  if (claims) return { kind: raw.examLevel, document: { vct: VCT.MARKSHEET, claims } };
  const stateBoard = readStateBoard(rows);
  if (stateBoard !== undefined) return stateBoard;
  const licence = readLicence(lines, at, rows);
  if (licence) return { kind: 'OTHER', document: licence };
  const degree = readDegree(lines, at);
  if (degree) return { kind: 'DEGREE', document: degree };
  const marksheet = readMarksheet(lines, at);
  return marksheet && { kind: examOf(lines)?.level ?? 'OTHER', document: marksheet };
}

const AUTHORITY = /\bunique identification authority of india\b|\bUIDAI\b/i;
/** Masked or not. It only shows what the document is. */
const NUMBER = /(?<![\dX*])(?:[X*]{4}|\d{4})[ -]?(?:[X*]{4}|\d{4})[ -]?\d{4}(?![\dX*])/i;

/** The file of DigiLocker has its headings as pictures, so only the labels of the person are text. */
const GROUPED = /(?<![\dX*-])(?:[X*]{4}|\d{4}) (?:[X*]{4}|\d{4}) \d{4}(?![\dX*-])/i;
const BIRTH = /\b(?:DOB|date of birth|year of birth|YOB)\b/i;
const GENDER = /\b(?:male|female|transgender)\b/i;

/** Papers with other numbers in the same groups, also of DigiLocker. */
const OTHER_NUMBER = /\b(?:APAAR|academic bank of credits?|ABC ID|ABHA|e-?shram|UAN)\b/i;

/** An Aadhaar PDF is only recognised, never read: its QR code has its own tab and consent text (DV-70). */
export const isAadhaar = (lines: readonly string[]): boolean =>
  typeOf(lines) === 'Aadhaar' ||
  (lines.some((l) => AUTHORITY.test(l)) && lines.some((l) => NUMBER.test(l))) ||
  ([GROUPED, BIRTH, GENDER].every((sign) => lines.some((l) => sign.test(l))) &&
    typeOf(lines) === 'Other document' &&
    !lines.some((l) => OTHER_NUMBER.test(l)));

/**
 * Does the certificate in the signature name UIDAI? A signature is never compressed, so the bytes of the
 * file show it, as text or as hexadecimal digits. This only keeps a file on the device; it proves nothing.
 */
export function namesUidai(pdf: Uint8Array): boolean {
  let text = '';
  for (let i = 0; i < pdf.length; i += 32_768)
    text += String.fromCharCode(...pdf.subarray(i, i + 32_768));
  return /UIDAI/.test(text) || /<[0-9a-f\s]*5549444149[0-9a-f\s]*>/i.test(text);
}

/** A picture: OCR can lose a letter of a label, so fewer signs are enough to stop (DV-75). */
export const mayBeAadhaar = (lines: readonly string[]): boolean =>
  isAadhaar(lines) ||
  lines.some((l) => AUTHORITY.test(l) || /\ba+dhaar\b|आधार/i.test(l)) ||
  (lines.some((l) => GROUPED.test(l)) &&
    lines.some((l) => BIRTH.test(l) || GENDER.test(l) || /\bgovernment of india\b/i.test(l)));

export type PaperKind = 'AADHAAR' | 'MARKSHEET' | 'DEGREE' | 'LICENCE' | 'LISTED' | 'UNKNOWN';
export interface Paper {
  kind: PaperKind;
  /** From a fixed list, never text of the page. */
  type: string;
}
const KIND_BY_VCT: Partial<Record<string, PaperKind>> = {
  [VCT.MARKSHEET]: 'MARKSHEET',
  [VCT.DEGREE_CERTIFICATE]: 'DEGREE',
  [VCT.DRIVING_LICENCE]: 'LICENCE',
};

/** Proves nothing: no signature is checked. */
export function paperOf(text: PageText, at: Date): Paper {
  const lines = linesOfRows(text.rows);
  if (isAadhaar(lines)) return { kind: 'AADHAAR', type: 'Aadhaar' };
  const type = typeOf(lines);
  const read = KIND_BY_VCT[factsOf(null, text, lines, at)?.document.vct ?? ''];
  if (read) return { kind: read, type };
  if (/marksheet/i.test(type)) return { kind: 'MARKSHEET', type };
  if (/degree/i.test(type)) return { kind: 'DEGREE', type };
  if (type === 'Driving licence') return { kind: 'LICENCE', type };
  return { kind: type === 'Other document' ? 'UNKNOWN' : 'LISTED', type };
}
