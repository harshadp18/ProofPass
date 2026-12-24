/** Class 10 and class 12 marksheets of any board: CBSE, CISCE (ICSE, ISC) and the State Boards. */
import { VCT } from '@proofpass/core';
import { toMarksheetClaims } from '../marksheet/claims';
import type { DocumentReader } from './document';
import { certified, marksOf, names, one, outcomeOf, valuesOf, yearsIn } from './lines';

const SHEET =
  /\b(?:statement of marks|marks? statement|mark ?sheet|marks ?sheet|marks ?memo(?:randum)?|memorandum of marks|grade (?:sheet|card|statement)|pass(?:ing)? certificate)\b/i;
/** Papers of a board that prove no result. */
const OTHER_PAPER =
  /\b(?:migration|provisional|character|transfer|leaving|eligibility|registration) certificate\b|\b(?:admit card|hall ticket|duplicate copy request)\b/i;
const BOARD =
  /\bboard of (?:\p{L}+[ ,&]+)*(?:education|examinations?|schooling)\b|\b(?:education|examination|assessment) (?:board|council)\b|\bcouncil (?:of|for) .*(?:education|examinations?)\b|\binstitute of open schooling\b/iu;
const PLAIN_LINE = /^[\p{L}\p{M}.,&()'’ -]{8,160}$/u;
const SENTENCE = /\b(?:this|that|has|have|issued|website|verify|under|rules?|by)\b/i;

const CLASS_12 =
  /\b(?:higher secondary|senior school certificate|senior secondary|intermediate|indian school certificate|pre[- ]?university|plus two)\b|\b(?:class|std\.?|standard)[ -]*(?:xii|12(?:th)?)\b|\b10 ?\+ ?2\b/gi;
const CLASS_10 =
  /\b(?:secondary school|certificate of secondary education|high school|matriculation|madhyamik|sslc)\b|\b(?:class|std\.?|standard)[ -]*(?:x|10(?:th)?)\b(?! ?\+)/i;
/** "Examinations" is part of the names of boards and officials, never of an examination. */
const EXAM_LINE = /\b(?:exam|examination|certificate|class|std|standard)\b/i;

export const boardOf = (lines: readonly string[]): string | undefined =>
  lines.find((l) => PLAIN_LINE.test(l) && BOARD.test(l) && !SENTENCE.test(l));

export type Level = 'CLASS_10' | 'CLASS_12';
function levelOf(line: string): Level | 'BOTH' | null {
  if (line.length > 120 || !EXAM_LINE.test(line) || BOARD.test(line)) return null;
  const rest = line.replace(CLASS_12, ' ');
  if (rest === line) return CLASS_10.test(line) ? 'CLASS_10' : null;
  // One heading for both examinations does not say which one this is.
  return /\bsecondary\b/i.test(rest) || CLASS_10.test(rest) ? 'BOTH' : 'CLASS_12';
}

/** The examination, only when every heading names the same class. */
export function examOf(lines: readonly string[]): { level: Level; index: number[] } | null {
  const found = lines.flatMap((line, i) => {
    const level = levelOf(line);
    return level ? [{ level, i }] : [];
  });
  const level = one(found.map((f) => f.level));
  if (!level || level === 'BOTH') return null;
  return { level, index: found.map((f) => f.i) };
}

/** On the heading, on the line below it ("FEBRUARY 2025"), or after its own label. */
function passingYear(lines: readonly string[], exam: number[]): number | null {
  const below = /^(?:held in )?(?:\p{L}+[ ,/'’-]*){0,4}\d{4}$/iu;
  const years = exam.flatMap((i) => [
    ...yearsIn(lines[i]!),
    ...(below.test(lines[i + 1] ?? '') ? yearsIn(lines[i + 1]!) : []),
  ]);
  const labelled = valuesOf(
    lines,
    'year(?: of (?:passing|examination))?|passing year|examination year',
  ).flatMap(yearsIn);
  return one([...years, ...labelled]) ?? null;
}

const MONTHS = /[ ,(/-]*(?:\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*[ ,/-]*)*$/iu;
/** The heading without its date: "SENIOR SCHOOL CERTIFICATE EXAMINATION, 2023". */
const titleOf = (heading: string): string =>
  heading
    .split(/(?:19|20)\d{2}/)[0]!
    .replace(MONTHS, '')
    .trim() || heading;

const NAME =
  "(?:full )?name(?: of(?: the)? (?:candidate|student|examinee))?|(?:candidate|student)(?:['’]?s)?(?: full)? name";

/** Each field for itself; what is missing or unclear is `null` or empty. */
export function marksheetFields(lines: readonly string[]) {
  const exam = examOf(lines);
  return {
    studentName: one([...names(valuesOf(lines, NAME)), ...certified(lines)]) ?? null,
    institutionOrBoard: boardOf(lines) ?? '',
    examTitle: exam ? titleOf(lines[exam.index[0]!]!) : '',
    examLevel: exam?.level ?? null,
    passingYear: String(passingYear(lines, exam?.index ?? []) ?? ''),
    result: outcomeOf(lines),
    percentageOrCgpa: marksOf(lines),
  };
}

export const readMarksheet: DocumentReader = (lines) => {
  if (!lines.some((l) => SHEET.test(l)) || lines.some((l) => OTHER_PAPER.test(l))) return null;
  const { examLevel, ...fields } = marksheetFields(lines);
  if (!fields.institutionOrBoard || !examLevel) return null;
  const claims = toMarksheetClaims({ ...fields, examLevel });
  return claims && { vct: VCT.MARKSHEET, claims };
};
