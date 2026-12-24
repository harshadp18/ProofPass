/** Driving licence. Number, address, blood group and birth date are not kept. */
import { CLAIM_SCHEMAS, computeAgeFacts, LICENCE_STATUS, VCT } from '@proofpass/core';
import { indiaDate, isoDate } from '../dates';
import type { DocumentReader } from './document';
import { names, one, valuesOf } from './lines';

const HEADING = /\bdriving licen[cs]e\b/i;
const NUMBER = /\b[A-Z]{2}[- ]?\d{2}[- /]?(?:\d{4}[- /]?\d{7}|\d{11})\b/;
const DATE = '(\\d{2}[-/](?:\\d{2}|[A-Za-z]{3})[-/]\\d{4})';
const BIRTH = new RegExp(`\\b(?:DOB|date of birth)\\s*[:–-]?\\s*${DATE}`, 'gi');
/** "Valid Till", "Validity (NT)", "Validity NT : from to until". The transport licence is separate. */
const VALID = new RegExp(
  `\\b(?:valid(?:ity)?(?: (?:till|up ?to|to|until))?|(?:date of )?expiry(?: date)?)\\s*(?:\\(?\\s*(NT|non[- ]?transport|TR|transport)\\s*\\)?)?\\s*[:–-]?\\s*(?:from\\s*)?${DATE}(?:\\s*(?:to|until|–|-)\\s*${DATE})?`,
  'gi',
);
const STATUS: Record<string, (typeof LICENCE_STATUS)[number]> = {
  ACTIVE: 'ACTIVE',
  VALID: 'ACTIVE',
  EXPIRED: 'EXPIRED',
  SUSPENDED: 'SUSPENDED',
  CANCELLED: 'CANCELLED',
  REVOKED: 'CANCELLED',
};

const NAME = "name(?: of(?: the)? (?:licen[cs]e )?holder)?|holder(?:['’]?s)? name";
/** The end of the licence for private vehicles, and the name. */
export const licenceFields = (lines: readonly string[]) => ({
  validUntil: one(
    [...lines.join('\n').matchAll(VALID)]
      .filter((m) => !/^t/i.test(m[1] ?? ''))
      .map((m) => isoDate(m[3] ?? m[2]!) ?? ''),
  ),
  name: one(names(valuesOf(lines, NAME))),
});

export const readLicence: DocumentReader = (lines, at) => {
  const heading = lines.some((l) => l.length <= 80 && HEADING.test(l) && !/\blearner/i.test(l));
  if (!heading || !lines.some((l) => NUMBER.test(l))) return null;
  const text = lines.join('\n');
  const today = indiaDate(at);

  const birth = one([...text.matchAll(BIRTH)].map((m) => isoDate(m[1]!) ?? ''));
  const { validUntil, name } = licenceFields(lines);
  if (!birth || birth >= today || !validUntil || !name) return null;

  // A status that we do not know is not read as "active".
  const printed = valuesOf(lines, '(?:licen[cs]e |dl )?status').map((s) => STATUS[s.toUpperCase()]);
  if (printed.includes(undefined)) return null;
  const status = one(printed as string[]);
  if (status === null) return null;
  const current = status ?? 'ACTIVE';
  const licenceStatus = current === 'ACTIVE' && validUntil < today ? 'EXPIRED' : current;

  const parsed = CLAIM_SCHEMAS[VCT.DRIVING_LICENCE].safeParse({
    ...computeAgeFacts(birth, today),
    licenceValid: licenceStatus === 'ACTIVE',
    licenceStatus,
    validUntil,
    name,
  });
  if (!parsed.success) return null;
  // "Valid" must not outlive the licence: it ends with that day in India.
  const end = Date.parse(`${validUntil}T18:30:00Z`) / 1000;
  return {
    vct: VCT.DRIVING_LICENCE,
    claims: parsed.data,
    ...(parsed.data.licenceValid ? { notAfter: end } : {}),
  };
};
