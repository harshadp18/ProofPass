/**
 * Fields of a picture whose text was recognised on the device of the holder (DV-75). They fill a form
 * that the holder checks, and a card that is never a credential. Nothing here proves anything, so an
 * unclear value stays empty.
 */
import { linesOfRows, pageCollector, type PageText } from '../marksheet/rows';
import { degreeFields } from './degree';
import { withHeadings } from './headings';
import { mayBeAadhaar, paperOf, type Paper } from './facts';
import { licenceFields } from './licence';
import { certified, names, one, valuesOf } from './lines';
import { marksheetFields } from './marksheet';
import { stateBoardPicture } from './state-board';

/** One recognised word, in pixels from the top left corner. */
export interface ScannedWord {
  text: string;
  left: number;
  right: number;
  /** Bottom and height of its line. */
  bottom: number;
  size: number;
}

/** Edges, ruled lines and dirt become words such as "|" or "—". */
const HAS_TEXT = /[\p{L}\p{N}:%&-]/u;

export function pageOfWords(words: readonly ScannedWord[]): PageText {
  const pages = pageCollector();
  pages.add(
    words
      .filter((w) => HAS_TEXT.test(w.text))
      .map((w) => ({
        str: w.text,
        hasEOL: false,
        // The y axis of a PDF goes up.
        transform: [w.size, 0, 0, w.size, w.left, -w.bottom],
        width: w.right - w.left,
        height: w.size,
      })),
  );
  return { ...pages.text, rows: withHeadings(pages.text.rows) };
}

const DOT = '•';
/** 12 digits or more, however they are grouped. */
const LONG_NUMBER = /(?<!\p{Nd})\p{Nd}(?:[\s.\-–]{0,2}\p{Nd}){11,}(?!\p{Nd})/gu;
/** The groups of an Aadhaar number, where the recognition took a digit for a letter. */
const GROUPS =
  /(?<![\p{L}\p{Nd}])(?:[\dOoQDIl|SsBbZzG]{4}[\s.\-–]{0,2}){2}[\dOoQDIl|SsBbZzG]{4}(?![\p{L}\p{Nd}])/gu;
const PAN = /(?<![\p{L}\p{Nd}])[A-Z01258]{5}[\s-]?[\dOQIlSBZ]{4}[\s-]?[A-Z](?![\p{L}\p{Nd}])/giu;
const digits = (text: string) => text.match(/\p{Nd}/gu)?.length ?? 0;
const dots = (text: string) => DOT.repeat([...text.replace(/[\s.\-–]/gu, '')].length);

/** Aadhaar and PAN numbers become dots before a text is shown or saved. */
export const maskNumbers = (text: string): string =>
  text
    .replace(LONG_NUMBER, dots)
    .replace(GROUPS, (m) => (digits(m) >= 8 ? dots(m) : m))
    .replace(PAN, (m) => (digits(m) >= 3 ? dots(m) : m));

export interface ScannedField {
  label: string;
  value: string;
}
export interface ScannedPaper extends Paper {
  fields: ScannedField[];
}

const HOLDER = '(?:full )?name(?: of(?: the)? (?:holder|applicant|owner))?';

/**
 * `AADHAAR` comes without fields: of that nothing is kept. `isMarksheet`: the holder says so, which
 * helps when the picture does not show it.
 */
export function scannedPaper(text: PageText, at: Date, isMarksheet = false): ScannedPaper {
  const lines = linesOfRows(text.rows);
  const seen = paperOf(text, at);
  const paper: Paper =
    isMarksheet && seen.kind === 'UNKNOWN' ? { kind: 'UNKNOWN', type: 'Marksheet' } : seen;
  // A marksheet can mention an Aadhaar number; an Aadhaar card is never a marksheet.
  const isStudy = paper.kind === 'MARKSHEET' || paper.kind === 'DEGREE';
  if (paper.kind === 'AADHAAR' || (!isStudy && mayBeAadhaar(lines)))
    return { kind: 'AADHAAR', type: 'Aadhaar', fields: [] };
  const form = (fields: Record<string, string | number | null | undefined>): ScannedPaper => ({
    ...paper,
    fields: Object.entries(fields).map(([label, value]) => ({
      label,
      value: maskNumbers(String(value ?? '')),
    })),
  });
  if (paper.type === 'Marksheet' || paper.kind === 'MARKSHEET') {
    const read = stateBoardPicture(text.rows) ?? marksheetFields(lines);
    return form({
      Name: read.studentName,
      Board: read.institutionOrBoard,
      Exam: read.examTitle,
      Year: read.passingYear,
      Result: read.result,
      'Percentage or CGPA': read.percentageOrCgpa,
    });
  }
  if (paper.kind === 'DEGREE') {
    const read = degreeFields(lines);
    return form({
      Name: read.studentName,
      University: read.institutionName,
      Degree: read.degreeName,
      Year: read.graduationYear,
      'Percentage or CGPA': read.percentageOrCgpa,
    });
  }
  if (paper.kind === 'LICENCE') {
    const read = licenceFields(text.rows, lines);
    return form({ Name: read.name, 'Valid until': read.validUntil });
  }
  return form({ Name: one([...names(valuesOf(lines, HOLDER)), ...certified(lines)]) });
}
