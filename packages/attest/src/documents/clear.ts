/**
 * What a genuine paper says clearly, when it gives no credential of its own (DV-77): its kind, the
 * holder, the authority that it names and its date. Never a number of any document, an address, a blood
 * group or a birth date. What is missing is said with a fixed code.
 */
import { indiaDate, isoDate } from '../dates';
import { linesOfRows, type PageText } from '../marksheet/rows';
import { degreeFields, degreeProblems } from './degree';
import type { Incomplete } from './document';
import { typeOf } from './generic';
import { licenceFields, licenceProblems } from './licence';
import { certified, names, one, valuesOf } from './lines';
import { marksheetFields } from './marksheet';
import { bodyRows } from './notes';
import { stateBoardFields } from './state-board';
import { plainTitle } from './title';

export interface Clear {
  documentType?: string;
  holderName?: string | null;
  issuingAuthority?: string | null;
  documentDate?: string | null;
  incomplete: Incomplete[];
}

const NAME =
  "(?:full )?name(?: of(?: the)? (?:candidate|student|examinee|graduate|learner|holder|applicant|beneficiary|owner))?|(?:candidate|student|learner|holder|applicant)(?:['’]?s)?(?: full)? name";
const AUTHORITY = 'issuing (?:authority|office)|issued by';
/** Only an office can be an authority: a line can also name an officer. */
const OFFICE =
  /\b(?:RTO|ARTO|DTO|RTA|RLA|SDM|office|department|directorate|ministry|government|board|council|university|institute|corporation|commission|authority|municipal(?:ity)?|panchayat|tahsil(?:dar)?|tehsil(?:dar)?|collector(?:ate)?|magistrate)\b/i;
const PERSON = /\b(?:shri|smt|kum|kumari|mr|mrs|ms|dr)\b/i;
const DATE = 'date of issue|issue date|issued on|dated?';

/** Letters only, so that a number or an address never comes with it. */
export function authorityIn(printed: string | null | undefined): string | null {
  const text = (printed ?? '').trim();
  const isPlain = /^\p{L}[\p{L}\p{M} .,&()'’/-]{2,119}$/u.test(text);
  return isPlain && OFFICE.test(text) && !PERSON.test(text) ? text : null;
}
const notAfterToday = (day: string | null | undefined, at: Date) =>
  day && day <= indiaDate(at) ? day : null;

export function clearFields(text: PageText, at: Date): Clear {
  const rows = bodyRows(text.rows);
  const lines = linesOfRows(rows);
  const listed = typeOf(lines);
  const documentType = listed === 'Other document' ? (plainTitle(lines) ?? undefined) : listed;

  if (listed === 'Driving licence') {
    const read = licenceFields(text.rows, lines);
    const incomplete = licenceProblems(read, at);
    return {
      documentType,
      holderName: read.name,
      issuingAuthority: authorityIn(read.authority),
      documentDate: incomplete.includes('DATES') ? null : notAfterToday(read.issued, at),
      incomplete: incomplete.length > 0 ? incomplete : ['DETAILS'],
    };
  }
  if (/marksheet/i.test(listed)) {
    const read = stateBoardFields(text.rows) ?? marksheetFields(lines);
    const missing: Incomplete[] = [
      ...(read.studentName ? [] : (['NAME'] as const)),
      ...(read.institutionOrBoard ? [] : (['BOARD'] as const)),
      ...(read.examTitle ? [] : (['EXAM'] as const)),
      ...(read.passingYear ? [] : (['YEAR'] as const)),
      ...(read.result ? [] : (['RESULT'] as const)),
      ...(read.percentageOrCgpa === null ? (['MARKS'] as const) : []),
    ];
    return {
      documentType,
      holderName: read.studentName,
      issuingAuthority: read.institutionOrBoard || null,
      incomplete: missing.length > 0 ? missing : ['DETAILS'],
    };
  }
  const labelled = {
    issuingAuthority: authorityIn(one(valuesOf(lines, AUTHORITY))),
    documentDate: notAfterToday(
      one(valuesOf(lines, DATE).map((v) => isoDate(v.split(' ')[0]!) ?? '')),
      at,
    ),
  };
  if (/degree/i.test(listed)) {
    // The notes stay in: the reader knows the layout by them.
    const all = linesOfRows(text.rows);
    const read = degreeFields(all);
    const incomplete = degreeProblems(all);
    return {
      ...labelled,
      documentType,
      holderName: read.studentName,
      issuingAuthority: read.institutionName,
      incomplete: incomplete.length > 0 ? incomplete : ['DETAILS'],
    };
  }
  const holderName = one([...names(valuesOf(lines, NAME)), ...certified(lines)]);
  const isEmpty =
    !documentType && !holderName && !labelled.issuingAuthority && !labelled.documentDate;
  return { ...labelled, documentType, holderName, incomplete: isEmpty ? ['PAGE'] : [] };
}
