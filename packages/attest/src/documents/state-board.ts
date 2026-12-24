/**
 * Statement of Marks of the Maharashtra State Board, class 10 (SSC) and class 12 (HSC), in all nine
 * divisions and in both templates of DigiLocker. The labels are data; the places are found on the page.
 * The seat number, the mother's name and the marks of the subjects are labels only: they are not read.
 */
import { VCT } from '@proofpass/core';
import { toMarksheetClaims } from '../marksheet/claims';
import type { RawMarksheet } from '../marksheet/profiles/profile';
import { linesOfRows, type Row } from '../marksheet/rows';
import type { ReadDocument } from './document';
import { partRows, valuesAt, wholeName, type Labels, type PartRow } from './labels';
import { one, outcomeWord, type Outcome } from './lines';

const LABELS: Labels = {
  name: /candidate['’]?s? (?:full )?name|(?:full )?name of (?:the )?(?:candidate|student)|student['’]?s? (?:full )?name/,
  mother: /(?:candidate['’]?s? )?mother['’]?s? (?:full )?name|name of (?:the )?mother/,
  father: /(?:candidate['’]?s? )?(?:father|guardian)['’]?s? (?:full )?name/,
  seat: /(?:seat|roll|index|statement|sr\.?|serial|centre|center|school|college|dist\.?(?:rict)?(?: ?& ?(?:school|college))?) ?(?:no\b\.?|number)/,
  stream: /stream(?=\s*:|$| [A-Z])/,
  held: /(?:month (?:and|&) )?year of (?:the )?(?:examination|exam|passing)|examination held in/,
  percentage: /percentage(?: of marks)?(?: obtained)?/,
  resultDate: /(?:date of|date of declaration of) (?:the )?result|result (?:date|declared on)/,
  result:
    /(?:final |overall )?result(?=\s*[:–-]|\s*$|\s+(?:pass|fail|a\.?t\.?k|absent|withheld|compart))/,
  total: /(?:grand )?total(?: marks)?|out of/,
  grade: /grade|remarks?|division(?=\s*:)/,
  date: /date(?=\s*:)/,
};

const BOARD = /Maharashtra State Board of Secondary (?:and|&) Higher Secondary Education/giu;
const SHEET = /\b(?:statement of marks|marks? ?statement|mark(?:s ?)?sheet)\b/i;
const OTHER_PAPER =
  /\b(?:migration|provisional|character|transfer|leaving|eligibility|passing) certificate\b|\bhall ticket\b/i;
/** A note at the end of the page can speak of other examinations. */
const HEADING = 90;
const NOTE = /^(?:\d+[.)]|note\b)/i;
/** Compared after the name of the board is taken away: it has "Higher Secondary" on every paper. */
const HSC =
  /\bhigher secondary (?:school )?(?:certificate|examination)\b|\bH\. ?S\. ?C\.?(?!\p{L})/iu;
const SSC =
  /\bsecondary school (?:certificate|examination)\b|\bsecondary certificate\b|\bS\. ?S\. ?C\.?(?!\p{L})/iu;
const HELD =
  /\b(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)\p{L}*\.?(?:\s*[-/,–]\s*\p{L}{3,9}\.?)?[\s,/–-]*((?:19|20)\d{2})\b/iu;
const NUMBER = /^\$?\s*(\d{1,3}(?:\.\d{1,2})?)\s*%?$/;
/** A failed candidate has these, or nothing, instead of a number. */
const NO_NUMBER = /^[-–—. ]*$/;

export type StateBoardResult = {
  kind: 'CLASS_10' | 'CLASS_12';
  document: ReadDocument;
};

function outcomeIn(rows: readonly PartRow[], page: readonly Row[]): Outcome | null {
  const labelled = valuesAt(rows, 'result').map((v) => outcomeWord(v.text) ?? 'OTHER');
  // Without a label only one cell that holds nothing else counts: "Passing Certificate" is no result.
  const alone = page.flatMap((r) => r.cells).flatMap((c) => outcomeWord(c.text) ?? []);
  const label = rows.some((r) => r.parts.some((p) => p.label === 'result'));
  if (label) return one([...labelled, ...alone]) ?? null;
  return alone.length === 1 ? alone[0]! : null;
}

function percentageIn(rows: readonly PartRow[]): string | null | undefined {
  const printed = valuesAt(rows, 'percentage').map((v) => v.text);
  const values = printed.filter((p) => !NO_NUMBER.test(p)).map((p) => NUMBER.exec(p)?.[1]);
  if (values.includes(undefined) || values.some((v) => Number(v) > 100)) return null;
  const value = one(values as string[]);
  return value ? `${value}%` : value;
}

function yearIn(parts: readonly PartRow[], lines: readonly string[], title: RegExp): string | null {
  const heading = lines.flatMap((line, i) =>
    title.test(line)
      ? lines
          .slice(i, i + 3)
          .flatMap((l) => HELD.exec(l)?.[1] ?? [])
          .slice(0, 1)
      : [],
  );
  const labelled = valuesAt(parts, 'held').flatMap(
    (v) => /(?<!\d)((?:19|20)\d{2})(?!\d)/.exec(v.text)?.[1] ?? [],
  );
  return one([...heading, ...labelled]) ?? null;
}

/** The fields as they are printed; `null` or empty when a value is missing, unclear or contradictory. */
export function stateBoardFields(
  rows: readonly Row[],
): (RawMarksheet & { examLevel: StateBoardResult['kind'] }) | null | undefined {
  const text = linesOfRows(rows).join('\n').replace(/\s+/g, ' ');
  const boards = [...text.matchAll(BOARD)].map((m) => m[0].replace('&', 'and'));
  if (boards.length === 0 || !SHEET.test(text) || OTHER_PAPER.test(text)) return undefined;

  // The name can go over two rows, so it is taken away word by word where the rows meet.
  const lines = withoutBoard(linesOfRows(rows));
  const heading = lines.filter((l) => l.length <= HEADING && !NOTE.test(l)).join(' | ');
  const higher = HSC.test(heading);
  const lower = SSC.test(heading.replace(new RegExp(HSC.source, 'giu'), ' '));
  if (higher === lower) return null;

  const parts = partRows(rows, LABELS);
  return {
    studentName: one(valuesAt(parts, 'name').flatMap((v) => wholeName(v, parts) ?? [])) ?? null,
    institutionOrBoard: one(boards) ?? '',
    examTitle: higher
      ? 'Higher Secondary Certificate Examination'
      : 'Secondary School Certificate Examination',
    examLevel: higher ? 'CLASS_12' : 'CLASS_10',
    passingYear: yearIn(parts, lines, higher ? HSC : SSC),
    result: outcomeIn(parts, rows),
    percentageOrCgpa: percentageIn(parts),
  };
}

/** From a picture (DV-79): what the label profile finds, also when the heading was not readable. */
export function stateBoardPicture(
  rows: readonly Row[],
): Omit<RawMarksheet, 'examLevel'> | undefined {
  const sure = stateBoardFields(rows);
  if (sure !== null) return sure;
  const parts = partRows(rows, LABELS);
  const lines = linesOfRows(rows);
  const boards = [...lines.join(' ').matchAll(BOARD)].map((m) => m[0].replace('&', 'and'));
  return {
    studentName: one(valuesAt(parts, 'name').flatMap((v) => wholeName(v, parts) ?? [])) ?? null,
    institutionOrBoard: one(boards) ?? '',
    examTitle: '',
    passingYear: one(lines.flatMap((l) => HELD.exec(l)?.[1] ?? [])) ?? null,
    result: outcomeIn(parts, rows),
    percentageOrCgpa: percentageIn(parts),
  };
}

/**
 * `undefined`: not a paper of such a board, so another reader may try. `null`: it is one, but a value
 * is missing, unclear or contradictory, and nobody may guess it.
 */
export function readStateBoard(rows: readonly Row[]): StateBoardResult | null | undefined {
  const fields = stateBoardFields(rows);
  const claims = fields && toMarksheetClaims(fields);
  if (!claims) return fields === undefined ? undefined : null;
  return { kind: fields.examLevel, document: { vct: VCT.MARKSHEET, claims } };
}

/** The lines without the name of the board, also when it goes over two of them. */
export function withoutBoard(lines: readonly string[]): string[] {
  const all = lines.join('\n');
  const across = new RegExp(BOARD.source.replaceAll(' ', '\\s+'), 'giu');
  return all.replace(across, (name) => name.replace(/[^\n]/g, '')).split('\n');
}
