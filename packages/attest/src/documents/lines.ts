/**
 * Small tools to read labelled values. Boards print the same facts in different places, so a value is
 * found by its label. Two different values for one fact are a contradiction, and then nothing is used.
 */

/** Lines of a page with single spaces, without empty ones. */
export const linesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.normalize('NFKC').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

/** The one value; `undefined` when there is none and `null` when they differ. */
export function one<T extends string | number>(values: readonly T[]): T | null | undefined {
  const keys = new Set(values.map((v) => String(v).toLowerCase()));
  return keys.size > 1 ? null : values[0];
}

/** The label of the next field on the same line, and what follows it. */
const NEXT_LABEL =
  /(?:^|[\s,/|(])(?:(?:candidate|student)['’]?s?\s+)?(?:mother|father|guardian|husband|spouse|roll|seat|enroll?ment|registration|regn?|index|school|college|cent(?:re|er)|date|dob|d\.o\.b|gender|sex|blood|year|examination|stream|address|valid(?:ity)?|status|s\/d\/w|s\/o|d\/o|w\/o|c\/o|son|daughter|wife)\b.*$/i;

/**
 * Text after `label` at the start of a line, or the next line when nothing follows it. A remark in
 * brackets under the label, such as "(Surname first)", is skipped.
 */
export function valuesOf(lines: readonly string[], label: string): string[] {
  const pattern = new RegExp(`^(?:${label})(?![\\p{L}'’])\\s*[:=–-]*\\s*(.*)$`, 'iu');
  return lines.flatMap((line, i) => {
    const match = pattern.exec(line);
    if (!match) return [];
    let value = match[1]!;
    if (!value) {
      const remark = /^\([^)]*\)$/.test(lines[i + 1] ?? '');
      value = lines[i + (remark ? 2 : 1)] ?? '';
    }
    return [value.replace(NEXT_LABEL, '').trim()];
  });
}

const TITLE = /^(?:mr|mrs|ms|miss|shri|smt|kum|kumari)\.? (?=\p{L})/iu;
/** Words of forms and sentences. A line with one of them is not a person's name. */
const NO_NAME =
  /\b(?:of|the|is|has|have|having|him|her|said|and|that|this|not|schools?|college|board|university|institute|names?|subjects?|marks?|certificate|examinations?|results?|grade|code|class|candidate|student|surname|first|full|government|govt|india|signature|address|issued?|degree|bachelor|master|number|no|male|female|authority|licen[cs]e|digitally|document|test)\b/i;

/** A person's name as printed, or `null`. */
export function personName(printed: string): string | null {
  const name = printed
    .replace(/^[/:\s]+|[/:;,\s]+$/g, '')
    .replace(TITLE, '')
    .trim();
  if (!/^\p{L}[\p{L}\p{M}.'’ -]{1,119}$/u.test(name) || name.split(' ').length > 8) return null;
  return NO_NAME.test(name) ? null : name;
}
export const names = (values: readonly string[]): string[] =>
  values.map(personName).filter((n) => n !== null);

/** The person in "This is to certify that …", on the same or the next line. */
const SENTENCE_END =
  /(?:^|[\s,])(?:has|have|having|had|is|was|of|with|bearing|roll|seat|son|daughter|s\/o|d\/o|passed|been|who)\b.*$|,.*$/i;
export function certified(lines: readonly string[]): string[] {
  const values = lines.flatMap((line, i) => {
    const match =
      /\b(?:certif(?:y|ies) that|(?:conferred|bestowed) (?:up)?on|awarded to)\s*:?\s*(.*)$/i.exec(
        line,
      );
    return match ? [(match[1] || (lines[i + 1] ?? '')).replace(SENTENCE_END, '')] : [];
  });
  return names(values);
}

export const yearsIn = (text: string): number[] =>
  [...text.matchAll(/(?<![\d/.-])(?:19[5-9]\d|20\d{2})(?!\d)/g)].map((m) => Number(m[0]));

/**
 * `81.50%` or `8.25 CGPA`; `undefined` when the document prints none, `null` when it is unclear. A
 * failed candidate has dashes or nothing instead of a number.
 */
export function marksOf(lines: readonly string[]): string | null | undefined {
  const text = lines.join('\n');
  const found: string[] = [];
  for (const [, colon, value] of text.matchAll(
    /\bpercentage(?: of marks| obtained)?[ ]?([:=])?[ ]?(\S*)/gi,
  )) {
    const number = /^(\d{1,3}(?:\.\d{1,2})?)%?$/.exec(value!)?.[1];
    if (number && Number(number) <= 100) found.push(`${number}%`);
    else if (number || (colon && !/^(?:[-–—]*|result)$/i.test(value!))) return null;
  }
  if (found.length === 0)
    for (const [, value] of text.matchAll(
      /\bCGP[AI]\b(?: of)?[ ]?[:=-]?[ ]?(\d{1,2}(?:\.\d{1,2})?)(?![\d.])/gi,
    )) {
      if (Number(value) > 10) return null;
      found.push(`${value} CGPA`);
    }
  return one(found);
}

const PASS =
  /^(?:pass(?:ed)?|qualified|successful|pass certificate awarded|(?:pass(?:ed)?[ ,]*(?:in|with)? )?(?:the )?(?:(?:first|second|third|pass) (?:class|division)(?: with distinction)?|distinction))$/i;
const FAIL = /^(?:fail(?:ed)?|unsuccessful|not qualified|pass certificate not awarded)$/i;

export type Outcome = 'PASS' | 'FAIL' | 'OTHER';
/** Results that are neither: allowed to keep terms, absent, withheld and so on. */
const OPEN =
  /^(?:A\.? ?T\.? ?K\.? ?T\.?|absent|withheld|compartment|reserved|pending|incomplete|not declared)$/i;
/** `null`: this is no result at all. */
export function outcomeWord(printed: string): Outcome | null {
  const word = printed.replace(/[.*\s]+$/, '').trim();
  if (PASS.test(word)) return 'PASS';
  if (FAIL.test(word)) return 'FAIL';
  return OPEN.test(printed.trim()) || OPEN.test(word) ? 'OTHER' : null;
}
/** The line "Result". Only fixed words count as a pass; anything else that is printed is `OTHER`. */
export function outcomeOf(lines: readonly string[]): Outcome | null {
  const outcomes = lines.flatMap((line, i): Outcome[] => {
    const match =
      /(?:^|\s)(?:final |overall )?result(?: status)?(?!\p{L})\s*([:=–-])?\s*(.*)$/iu.exec(line);
    if (!match || /^(?:dates?|declar|of|sheet|on|and|will|can)/i.test(match[2]!)) return [];
    const [, colon, rest] = match;
    const value = (rest || (lines[i + 1] ?? ''))
      .replace(
        /[\s,;(]*\b(?:percentage|division(?= ?[:=]| (?:first|second|third))|grade|dated?|total|cgp[ai]|sgp[ai]|remarks?)\b.*$/i,
        '',
      )
      .replace(/[.*\s]+$/, '')
      .trim();
    if (PASS.test(value)) return ['PASS'];
    if (FAIL.test(value)) return ['FAIL'];
    return colon && /^\p{L}/u.test(value) ? ['OTHER'] : [];
  });
  return one(outcomes) ?? null;
}
