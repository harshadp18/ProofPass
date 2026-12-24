/** Degree and convocation certificates, and final-year marksheets, of Indian universities. */
import { CLAIM_SCHEMAS, VCT } from '@proofpass/core';
import type { DocumentReader } from './document';
import { certified, marksOf, names, one, outcomeOf, valuesOf, yearsIn } from './lines';

const MUMBAI = /\b(?:university of (?:mumbai|bombay)|mumbai university|mumbai vidyapeeth)\b/i;
const UNIVERSITY =
  /^(?:the )?((?:university of \p{L}[\p{L} ]*|\p{L}[\p{L}.'’& -]* university|(?:indian|national) institute of [\p{L} ]+)(?:, ?[\p{L} ]+)?)$/iu;

const SHEET =
  /\b(?:statement of marks|marks? ?sheet|marks? statement|grade (?:card|sheet)|transcript|result sheet)\b/i;
const CONFERRED =
  /\b(?:has been|been|was|is|have|hereby) (?:duly |hereby )?(?:conferred|awarded|admitted)\b|\bconferred (?:up)?on\b|\badmitted to the degree\b/i;
/** Papers that come before or stand beside a degree. */
const NOT_YET =
  /\bprovisional|\bnot (?:been |yet )*(?:conferred|awarded)|\bwill be (?:conferred|awarded)|\bhonorary\b|\bhonoris causa\b|\bpassing certificate\b/i;

/** Short forms that marksheets print. */
const SHORT: Record<string, string> = {
  BE: 'Bachelor of Engineering',
  BTECH: 'Bachelor of Technology',
  BSC: 'Bachelor of Science',
  BCOM: 'Bachelor of Commerce',
  BA: 'Bachelor of Arts',
  BMS: 'Bachelor of Management Studies',
  BCA: 'Bachelor of Computer Applications',
  BBA: 'Bachelor of Business Administration',
  ME: 'Master of Engineering',
  MTECH: 'Master of Technology',
  MSC: 'Master of Science',
  MCOM: 'Master of Commerce',
  MA: 'Master of Arts',
  MCA: 'Master of Computer Applications',
  MBA: 'Master of Business Administration',
};
const SHORT_FORM =
  /\b((?:B|M)\.? ?(?:E|Tech|Sc|Com|A|MS|CA|BA)\b\.?)(?: ?\(([\p{L}&. ,-]+)\))?(?= *(?:\(|sem|part|year|exam|degree|$|[-:,]))/iu;

const LONG_FORM = /\b((?:bachelor|master|doctor) of \p{L}.*)$/iu;
const LONG_END =
  /\s*(?:[.;:\d(]|,? (?:in the|with|at the|held|has|having|on|was|is|conferred|awarded|under|for|from|sem(?:ester)?|exam(?:ination)?|degree|programme|course|by|and (?:has|was|is))\b).*$/i;

function degreeName(lines: readonly string[]): string | null {
  const long = lines.flatMap((line, i) => {
    const start = LONG_FORM.exec(line)?.[1];
    if (!start) return [];
    // "Bachelor of Engineering" / "in Computer Engineering" / "in the First Class"
    const next = lines[i + 1] ?? '';
    const whole = /^in (?!the\b)\p{L}/iu.test(next) ? `${start} ${next}` : start;
    return [whole.replace(LONG_END, '').replace(/[ ,]+$/, '')];
  });
  // The short and the full title of one degree may both be there; the full one is used.
  const longest = [...long].sort((a, b) => b.length - a.length)[0];
  if (longest)
    return long.every((l) => longest.toLowerCase().startsWith(l.toLowerCase())) ? longest : null;
  const short = lines.flatMap((line) => {
    const match = SHORT_FORM.exec(line);
    const full = match && SHORT[match[1]!.replace(/[. ]/g, '').toUpperCase()];
    return full ? [match[2] ? `${full} (${match[2].trim()})` : full] : [];
  });
  return one(short) ?? null;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
/** Is this the last examination of the course? Only a printed semester or "final" says so. */
function isFinal(lines: readonly string[], degree: string): boolean {
  const semesters = lines.flatMap((line) =>
    [...line.matchAll(/\bsem(?:ester)?\b\.?[ :-]*(viii|vii|vi|iv|v|iii|ii|i|[1-8])\b/gi)].map(
      ([, n]) => Number(n) || ROMAN.indexOf(n!.toUpperCase()) + 1,
    ),
  );
  if (semesters.length === 0)
    return lines.some((l) => /\bfinal (?:year|semester|examination)\b/i.test(l));
  const last = Math.max(...semesters);
  if (/^master/i.test(degree)) return last === 4;
  if (/^bachelor of (?:engineering|technology)/i.test(degree)) return last === 8;
  return /^bachelor/i.test(degree) && (last === 6 || last === 8);
}

function graduationYear(lines: readonly string[]): number | null {
  const near = (word: RegExp) =>
    one(
      lines.flatMap((line, i) => {
        if (!word.test(line)) return [];
        const here = yearsIn(line);
        return here.length > 0 ? here : yearsIn(lines[i + 1] ?? '');
      }),
    );
  // The convocation decides; without one, the examination.
  for (const word of [
    /\bconvocation\b/i,
    /\byear of (?:passing|convocation|award)\b/i,
    /\b(?:held in|examination|exam|passed)\b/i,
  ]) {
    const year = near(word);
    if (year !== undefined) return year;
  }
  return null;
}

function universityOf(lines: readonly string[]): string | null {
  if (lines.some((l) => MUMBAI.test(l))) return 'University of Mumbai';
  const line = lines.find((l) => l.length <= 120 && UNIVERSITY.test(l));
  return line ? UNIVERSITY.exec(line)![1]! : null;
}

/** Each field for itself; what is missing or unclear is `null` or not set. */
export const degreeFields = (lines: readonly string[]) => ({
  studentName: one([
    ...names(
      valuesOf(
        lines,
        "(?:full )?name(?: of(?: the)? (?:candidate|student|graduate|learner))?|(?:candidate|student|learner)(?:['’]?s)? name",
      ),
    ),
    ...certified(lines),
  ]),
  institutionName: universityOf(lines),
  degreeName: degreeName(lines),
  graduationYear: graduationYear(lines),
  percentageOrCgpa: marksOf(lines),
});

export const readDegree: DocumentReader = (lines) => {
  const { percentageOrCgpa, ...fields } = degreeFields(lines);
  const { institutionName, degreeName: degree } = fields;
  if (!institutionName || !degree) return null;

  const text = lines.join(' ');
  let completionStatus: 'CONFERRED' | 'FINAL_YEAR_PASSED' | 'NOT_COMPLETED';
  // The small print of a marksheet can speak of the degree, so a marksheet never confers one.
  if (lines.some((l) => SHEET.test(l))) {
    const outcome = outcomeOf(lines);
    if (!isFinal(lines, degree) || !outcome || outcome === 'OTHER') return null;
    completionStatus = outcome === 'PASS' ? 'FINAL_YEAR_PASSED' : 'NOT_COMPLETED';
  } else if (CONFERRED.test(text) && !NOT_YET.test(text)) completionStatus = 'CONFERRED';
  else return null;

  const parsed = CLAIM_SCHEMAS[VCT.DEGREE_CERTIFICATE].safeParse({
    degreeAwarded: completionStatus === 'CONFERRED',
    completionStatus,
    ...fields,
    ...(percentageOrCgpa === undefined ? {} : { percentageOrCgpa }),
  });
  return parsed.success ? { vct: VCT.DEGREE_CERTIFICATE, claims: parsed.data } : null;
};
