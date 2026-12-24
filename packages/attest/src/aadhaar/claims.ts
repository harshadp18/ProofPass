/** Document fields → credential claims (SPEC §5.14.2 "Claims"). The birth date ends here. */
import { computeAgeFacts } from '@proofpass/core';
import { indiaDate, isoDate } from '../dates';
import type { AadhaarFields } from './parse';

export interface AadhaarClaims {
  ageOver18: boolean;
  ageOver21: boolean;
  name: string;
  gender: 'M' | 'F' | 'T';
  state: string;
}

/** ISO date, or `null`. A year alone means 31 December: the youngest possible age. */
function isoBirthDate(dob: string): string | null {
  const year = /^(\d{4})$/.exec(dob);
  if (year) return `${year[1]}-12-31`;
  return isoDate(dob);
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
