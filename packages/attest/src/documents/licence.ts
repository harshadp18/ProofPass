/**
 * Driving licence, in the layout of DigiLocker and in one with other labels. The number, the address, the
 * blood group and the birth date are not kept. Only a licence that is valid today becomes a licence
 * credential, so an expired one can never answer `driving-licence-check` (DV-77).
 */
import { CLAIM_SCHEMAS, computeAgeFacts, LICENCE_STATUS, VCT } from '@proofpass/core';
import { indiaDate, isoDate } from '../dates';
import type { Row } from '../marksheet/rows';
import type { Incomplete, ReadDocument } from './document';
import { partRows, valuesAt, wholeName, type Labels } from './labels';
import { names, one, valuesOf } from './lines';
import { bodyLines, bodyRows, lineOf } from './notes';

/** Written from about ten public copies of 2020 to 2026. Change it when a genuine file passes (TA-13). */
export const LICENCE_LAYOUT = { id: 'digilocker-licence', testedWithRealFile: false } as const;

/** `undefined`: not printed. `null` or empty: printed, but unclear. Dates are `YYYY-MM-DD`. */
export interface LicenceFields {
  name: string | null | undefined;
  birth: string | null | undefined;
  issued: string | null | undefined;
  validUntil: string | null | undefined;
  /** `undefined` in the list: a word that we do not know, and that is not read as "active". */
  status: ((typeof LICENCE_STATUS)[number] | undefined)[];
  authority: string | null | undefined;
}

const HEADING = /\bdriving licen[cs]e\b/i;
const isHeading = (l: string) => l.length <= 80 && HEADING.test(l) && !/\blearner/i.test(l);

/* --- The layout of DigiLocker ------------------------------------------------------------------ */

const LABELS: Labels = {
  name: /name(?=\s*(?::|$))/,
  authority: /issuing authority/,
  classes: /authori[sz]ation to drive/,
  issued: /date of issue|issue date|issued on/,
  number: /(?:driving )?licen[cs]e (?:no\b\.?|number)|DL (?:no\b\.?|number)/,
  expiry: /(?:date of )?expiry(?: date)?|valid(?:ity)? ?(?:up ?to|till|until)/,
  birth: /DOB|D\.O\.B\.?|date of birth/,
  blood: /blood group/,
  parent: /(?:[SDWC]\/){1,3}[ODWH]\b(?: of)?/,
  address: /(?:present|permanent)(?: address)?(?=\s*(?::|$))|address/,
  signed: /digitally signed/,
  date: /date(?=\s*:)/,
};
/** With the title, three of these make it this layout. */
const SIGNS = ['authority', 'classes', 'number', 'birth'];
const DAY_FIRST = /^(\d{2}[-/](?:\d{2}|[A-Za-z]{3})[-/]\d{4})(?!\d)/;

function lockerLicence(rows: readonly Row[]): LicenceFields | undefined {
  const page = bodyRows(rows);
  if (!page.some((r) => isHeading(lineOf(r)))) return undefined;
  // The values are found by their labels, because two labels often stand in one line.
  const parts = partRows(page, LABELS);
  const printed = new Set(parts.flatMap((r) => r.parts.map((p) => p.label)));
  if (SIGNS.filter((label) => printed.has(label)).length < 3) return undefined;

  const day = (label: string) =>
    printed.has(label)
      ? (one(valuesAt(parts, label).map((v) => isoDate(DAY_FIRST.exec(v.text)?.[1] ?? '') ?? '')) ??
        null)
      : undefined;
  return {
    name: one(valuesAt(parts, 'name').flatMap((v) => wholeName(v, parts) ?? [])),
    birth: day('birth'),
    issued: day('issued'),
    validUntil: day('expiry'),
    status: [],
    authority: one(valuesAt(parts, 'authority').map((v) => v.text)),
  };
}

/* --- Other labels ------------------------------------------------------------------------------ */

const NUMBER = /\b[A-Z]{2}[- ]?\d{2}[- /]?(?:\d{4}[- /]?\d{7}|\d{11})\b/;
const DATE = '(\\d{2}[-/](?:\\d{2}|[A-Za-z]{3})[-/]\\d{4})';
const BIRTH = new RegExp(`\\b(?:DOB|date of birth)\\s*[:–-]?\\s*${DATE}`, 'gi');
const ISSUED = new RegExp(`\\b(?:date of issue|issue date|issued on)\\s*[:–-]?\\s*${DATE}`, 'gi');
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

function otherLicence(lines: readonly string[]): LicenceFields {
  const text = lines.join('\n');
  const day = (label: RegExp) =>
    one([...text.matchAll(label)].map((m) => isoDate(m[1]!) ?? '')) as string | null | undefined;
  return {
    name: one(names(valuesOf(lines, NAME))),
    birth: day(BIRTH),
    issued: day(ISSUED),
    validUntil: one(
      [...text.matchAll(VALID)]
        .filter((m) => !/^t/i.test(m[1] ?? ''))
        // The end of the licence for private vehicles.
        .map((m) => isoDate(m[3] ?? m[2]!) ?? ''),
    ),
    status: valuesOf(lines, '(?:licen[cs]e |dl )?status').map((s) => STATUS[s.toUpperCase()]),
    authority: one(valuesOf(lines, 'issuing authority')),
  };
}

/* --- Both -------------------------------------------------------------------------------------- */

/** Each field for itself, from whichever layout this is. */
export const licenceFields = (rows: readonly Row[], lines: readonly string[]): LicenceFields =>
  lockerLicence(rows) ?? otherLicence(lines);

/** Why these fields make no licence credential; empty when they do. */
export function licenceProblems(fields: LicenceFields, at: Date): Incomplete[] {
  const { name, birth, issued, validUntil, status } = fields;
  const today = indiaDate(at);
  const missing: Incomplete[] = [
    ...(name ? [] : (['NAME'] as const)),
    ...(birth ? [] : (['BIRTH_DATE'] as const)),
    ...(validUntil ? [] : (['EXPIRY_DATE'] as const)),
  ];
  if (!birth || !validUntil) return missing;
  // Dates in a wrong order say that something was misread.
  const inOrder =
    birth < today &&
    birth < validUntil &&
    (issued === undefined || (!!issued && birth < issued && issued < validUntil));
  if (!inOrder) return [...missing, 'DATES'];
  const printed = status.includes(undefined) ? null : one(status as string[]);
  if (printed === null) return [...missing, 'LICENCE_STATUS'];
  if ((printed ?? 'ACTIVE') !== 'ACTIVE' || validUntil < today)
    return [...missing, 'LICENCE_NOT_VALID'];
  return missing;
}

function licenceOf(fields: LicenceFields, at: Date): ReadDocument | null {
  if (licenceProblems(fields, at).length > 0) return null;
  const parsed = CLAIM_SCHEMAS[VCT.DRIVING_LICENCE].safeParse({
    ...computeAgeFacts(fields.birth!, indiaDate(at)),
    licenceValid: true,
    licenceStatus: 'ACTIVE',
    validUntil: fields.validUntil,
    name: fields.name,
  });
  if (!parsed.success) return null;
  // "Valid" must not outlive the licence: it ends with that day in India.
  const notAfter = Date.parse(`${fields.validUntil}T18:30:00Z`) / 1000;
  return { vct: VCT.DRIVING_LICENCE, claims: parsed.data, notAfter };
}

export function readLicence(
  lines: readonly string[],
  at: Date,
  rows: readonly Row[] = [],
): ReadDocument | null {
  const locker = lockerLicence(rows);
  if (locker) return licenceOf(locker, at);
  // A note can name the paper too, but it is no title.
  const body = bodyLines(lines);
  if (!body.some(isHeading) || !body.some((l) => NUMBER.test(l))) return null;
  return licenceOf(otherLicence(body), at);
}
