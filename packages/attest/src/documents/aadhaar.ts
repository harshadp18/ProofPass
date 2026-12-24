/**
 * The Aadhaar PDF of DigiLocker. Gives the same claims as the Secure QR code: the birth date becomes
 * two age facts, and number, address and photo are never read into a claim.
 */
import { VCT } from '@proofpass/core';
import { toClaims } from '../aadhaar/claims';
import type { DocumentReader } from './document';
import { names, one, valuesOf } from './lines';

const AUTHORITY = /\bunique identification authority of india\b|\bUIDAI\b/i;
/** Masked or not. It only shows what the document is. */
const NUMBER = /(?<![\dX*])(?:[X*]{4}|\d{4})[ -]?(?:[X*]{4}|\d{4})[ -]?\d{4}(?![\dX*])/i;
const BIRTH =
  /(?:^|[\s/])(?:DOB|date of birth|year of birth|YOB)\s*[:–-]?\s*(\d{2}[-/]\d{2}[-/]\d{4}|\d{4})(?!\d)/i;
const GENDERS: Record<string, string> = { MALE: 'M', FEMALE: 'F', TRANSGENDER: 'T' };

const STATES = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];
const STATE = new RegExp(
  `(?<!\\p{L})(${STATES.join('|').replaceAll(' and ', ' (?:and|&) ')})[\\s,.–-]*(?:PIN(?: code)?[\\s:]*)?\\d{6}(?!\\d)`,
  'giu',
);

/** The state in front of the PIN code; a village can have the name of another state. */
function stateOf(lines: readonly string[]): string | null {
  const plain = (s: string) => s.toLowerCase().replaceAll('&', 'and');
  const found = [
    ...[...lines.join(' ').matchAll(STATE)].map((m) => m[1]!),
    ...valuesOf(lines, 'state'),
  ];
  const state = one(found.map(plain));
  return (state && STATES.find((s) => plain(s) === state)) || null;
}

export const readAadhaar: DocumentReader = (lines, at) => {
  if (!lines.some((l) => AUTHORITY.test(l)) || !lines.some((l) => NUMBER.test(l))) return null;
  const births = lines.flatMap((line, i) => {
    const match = BIRTH.exec(line);
    return match ? [{ dob: match[1]!, i }] : [];
  });
  const dob = one(births.map((b) => b.dob));
  const gender = one(
    lines
      .flatMap((l) => [...l.matchAll(/(?<!\p{L})(FEMALE|MALE|TRANSGENDER)(?!\p{L})/giu)])
      .map((m) => GENDERS[m[1]!.toUpperCase()]!),
  );
  // With a label, or as the line above the birth date, as on the card.
  const labelled = names(valuesOf(lines, 'name'));
  const above = names(births.map((b) => lines[b.i - 1] ?? ''));
  const name = one(labelled.length > 0 ? labelled : above);
  const state = stateOf(lines);
  if (!dob || !gender || !name || !state) return null;
  const claims = toClaims({ name, dob, gender, state }, at);
  return claims && { vct: VCT.AADHAAR_QR, claims };
};
