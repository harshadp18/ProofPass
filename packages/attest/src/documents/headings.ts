/**
 * Printed words that every such paper has. The recognition can take a letter of them for another one,
 * and then a label is not found. Only these fixed words are put right, never a value (DV-79).
 */
import type { Row } from '../marksheet/rows';

const KNOWN = [
  'Maharashtra State Board of Secondary and Higher Secondary Education',
  'Central Board of Secondary Education',
  'Council for the Indian School Certificate Examinations',
  'Higher Secondary Certificate Examination',
  'Higher Secondary School Certificate Examination',
  'Secondary School Certificate Examination',
  'Secondary School Leaving Certificate Examination',
  'Senior School Certificate Examination',
  'Secondary School Examination',
  'Statement of Marks',
  'Marks Statement',
  "Candidate's Full Name",
  'Name of the Candidate',
  'Percentage',
  'University of Mumbai',
  'Driving Licence',
  'Digitally Verifiable Document',
].map((text) => ({
  text,
  words: text.split(' ').length,
  /** It tells one board or examination from another, so it must fit by itself. */
  first: text.split(' ')[0]!.toLowerCase(),
}));
/** Wrong letters that are accepted. Nothing else on a page is close to a long heading. */
const allowedIn = (text: string): number =>
  Math.floor(text.length * (text.length < 30 ? 0.16 : 0.3));

/** Letters to change, to add or to leave out; `limit + 1` when there are more. */
export function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(
        Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)),
      );
    if (Math.min(...next) > limit) return limit + 1;
    row = next;
  }
  return row[b.length]!;
}

/** Behind a heading, and not a part of it. */
const MARKS = /[.,:;]*$/;

function startsLike(found: string, first: string): boolean {
  const limit = Math.max(1, Math.floor(first.length / 4));
  return distance(found.slice(0, first.length), first, limit) <= limit;
}

interface Match {
  text: string;
  errors: number;
  from: number;
  count: number;
}
/** The best of all: one that is printed right is never taken for a similar one. */
function bestMatch(words: readonly string[]): Match | null {
  let best: Match | null = null;
  for (const known of KNOWN) {
    const wanted = known.text.toLowerCase();
    const allowed = allowedIn(wanted);
    // Lost or extra spaces change the number of words.
    for (let count = 1; count <= known.words + 2; count++)
      for (let from = 0; from + count <= words.length; from++) {
        const limit = Math.min(allowed, best ? best.errors - 1 : allowed);
        if (limit < 0) return best;
        const found = words
          .slice(from, from + count)
          .join(' ')
          .replace(MARKS, '')
          .toLowerCase();
        const errors = distance(found, wanted, limit);
        if (errors <= limit && startsLike(found, known.first))
          best = { text: known.text, errors, from, count };
      }
  }
  return best;
}

/** The text with its known headings and labels as they are printed. */
export function repairHeadings(printed: string): string {
  const words = printed.split(' ');
  const match = bestMatch(words);
  if (!match) return printed;
  const end = match.from + match.count;
  const before = words.slice(0, match.from).join(' ');
  const after = words.slice(end).join(' ');
  return [
    before && repairHeadings(before),
    match.errors > 0
      ? match.text + MARKS.exec(words[end - 1]!)![0]
      : words.slice(match.from, end).join(' '),
    after && repairHeadings(after),
  ]
    .filter(Boolean)
    .join(' ');
}

/** "ofHigherSecondary Education": spaces that were lost, only in the name of a board or a university. */
const splitWords = (text: string): string =>
  /board|council|university|education/i.test(text)
    ? text.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    : text;

export const withHeadings = (rows: readonly Row[]): Row[] =>
  rows.map((row) => ({
    ...row,
    cells: row.cells.map((cell) => ({ ...cell, text: repairHeadings(splitWords(cell.text)) })),
  }));
