/**
 * The notes that DigiLocker prints under a paper, and the stamp of the signature. They speak about
 * documents in general, so nothing is read from them but the word "DigiLocker".
 */
import type { Row } from '../marksheet/rows';

/** Worth something only inside a file that DigiLocker's own certificate signed. */
export const mentionsDigiLocker = (text: string): boolean => /\bdigi\s?locker\b/i.test(text);

const START = /^notes?\s*(?:[:.-]|$)|^1\s?[.)]\s*this\b/i;
const SENTENCE =
  /\bdigi\s?locker\b|\bnational academic depository\b|\b(?:IT|information technology) act\b/i;
const STAMP =
  /^(?:digitally signed\b|signature (?:not )?verified\b|(?:reason|location)\s*:|date\s*:\s*\d{2}[-/.]\d{2}[-/.]\d{4}\s+\d{1,2}:\d{2})/i;

/** The lines of one page without its notes. */
export function bodyLines(lines: readonly string[]): string[] {
  const start = lines.findIndex((l) => START.test(l));
  return (start === -1 ? lines : lines.slice(0, start)).filter(
    (l) => !SENTENCE.test(l) && !STAMP.test(l),
  );
}

export const lineOf = (row: Row): string => row.cells.map((c) => c.text).join(' ');

/** The same for the rows of all pages. */
export function bodyRows(rows: readonly Row[]): Row[] {
  const start = new Map<number, number>();
  rows.forEach((row, i) => {
    if (!start.has(row.page) && START.test(lineOf(row))) start.set(row.page, i);
  });
  return rows.filter((row, i) => {
    const line = lineOf(row);
    return i < (start.get(row.page) ?? Infinity) && !SENTENCE.test(line) && !STAMP.test(line);
  });
}
