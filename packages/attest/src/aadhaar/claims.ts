/** Document fields → credential claims (SPEC §5.14.2 "Claims"). The birth date ends here. */
import { computeAgeFacts } from '@proofpass/core';
import type { AadhaarFields } from './parse';

export interface AadhaarClaims {
  ageOver18: boolean;
  ageOver21: boolean;
  name: string;
  gender: 'M' | 'F' | 'T';
  state: string;
}

/** Calendar day in India. */
export const indiaDate = (at: Date): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);

/** ISO date, or `null`. A year alone means 31 December: the youngest possible age. */
function isoBirthDate(dob: string): string | null {
  const year = /^(\d{4})$/.exec(dob);
  if (year) return `${year[1]}-12-31`;
  const m = /^(\d{2})([-/])(\d{2})\2(\d{4})$/.exec(dob);
  if (!m) return null;
  const iso = `${m[4]}-${m[3]}-${m[1]}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const isText = (s: string) => s.length >= 1 && s.length <= 120;

/** `null` when a required value is missing or malformed: ProofPass does not guess. */
export function toClaims(fields: AadhaarFields, at: Date): AadhaarClaims | null {
  const birthDate = isoBirthDate(fields.dob);
  const name = clean(fields.name);
  const state = clean(fields.state);
  const { gender } = fields;
  if (!birthDate || !isText(name) || !isText(state)) return null;
  if (gender !== 'M' && gender !== 'F' && gender !== 'T') return null;
  return { ...computeAgeFacts(birthDate, indiaDate(at)), name, gender, state };
}
