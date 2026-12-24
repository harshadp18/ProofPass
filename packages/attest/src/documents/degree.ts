/** Degree and convocation certificates, and final-year marksheets, of Indian universities. */
import { CLAIM_SCHEMAS, VCT } from '@proofpass/core';
import type { DocumentReader, Incomplete } from './document';
import { certified, marksOf, names, one, outcomeOf, personName, valuesOf, yearsIn } from './lines';
import { bodyLines, mentionsDigiLocker } from './notes';

/**
 * The layout of DigiLocker's National Academic Depository, from about five public copies. The sentence in
 * the middle is not known word by word, so its parts are looked for one by one (TA-13).
 */
export const DEGREE_LAYOUT = { id: 'digilocker-nad-degree', testedWithRealFile: false } as const;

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

/** `Bachelor of Technology (Civil Engineering) for the …` ends after its branch. */
function cleanDegree(printed: string): string {
  const [, title, branch] = /^([^(]*?) ?\((\p{L}[\p{L}&., /-]*)\)/u.exec(printed) ?? [];
  const name = (text: string) => text.replace(LONG_END, '').replace(/[ ,]+$/, '');
  const isBranch =
    branch && name(title!) === title && !/\b(?:class|division|semester)\b/i.test(branch);
  return isBranch ? `${title} (${branch.trim()})` : name(printed);
}

function degreeName(lines: readonly string[]): string | null {
  const long = lines.flatMap((line, i) => {
    const start = LONG_FORM.exec(line)?.[1];
    if (!start) return [];
    // "Bachelor of Engineering" / "in Computer Engineering" / "in the First Class"
    const next = lines[i + 1] ?? '';
    const isOpen = /\([^)]*$/.test(start) || /^\([\p{L}&., -]+\)/u.test(next);
    const whole = isOpen || /^in (?!the\b)\p{L}/iu.test(next) ? `${start} ${next}` : start;
    return [cleanDegree(whole)];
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

/** "SEPTEMBER-2023", but not the day "06-SEP-2023". */
const monthYearsIn = (text: string): number[] =>
  [
    ...text.matchAll(
      /(?<![\p{L}\d]|\d[ /-])(?:jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec)\p{L}*\.?[ ,/–-]*((?:19[5-9]|20\d)\d)(?!\d)/giu,
    ),
  ].map((m) => Number(m[1]));

function graduationYear(lines: readonly string[]): number | null {
  const near = (word: RegExp) =>
    one(
      lines.flatMap((line, i) => {
        if (!word.test(line)) return [];
        const here = [...yearsIn(line), ...monthYearsIn(line)];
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

const PERSON =
  /\b(?:certif(?:y|ies) that|awarded to|(?:conferred|bestowed) (?:up)?on)\s*:?\s*(.{2,140}?),?\s+(?:has|have|having|had|is|was|son|daughter|wife|[SDWC]\/[ODW]|bearing|with|enroll?ment|registration|roll)\b/i;
const DEGREE_OF =
  /\bdegree of\s*:?\s*(.{4,200}?)\s*(?=\b(?:for the|in the|at the|held|with|having|on|dated?|examination|from|during|under|first|second|third|cgpa|registrar|controller|vice|chancellor|issued|place|signature)\b|$)/i;

/** The whole page as one text, so that a name or a degree can go over two lines. */
function lockerDegreeFields(lines: readonly string[]) {
  const body = bodyLines(lines);
  if (!lines.some(mentionsDigiLocker) || !body.some((l) => /^degree certificate$/i.test(l)))
    return undefined;
  const text = body.join(' ');
  const degree = DEGREE_OF.exec(text)?.[1];
  const isDegree = degree && /^(?:bachelor|master|doctor)s?\b[\p{L} &.,()/-]*$/iu.test(degree);
  return {
    studentName: personName(PERSON.exec(text)?.[1] ?? '') ?? fieldsIn(body).studentName,
    institutionName: universityOf(body),
    degreeName: isDegree ? cleanDegree(degree) : degreeName(body),
    graduationYear: graduationYear(body),
    percentageOrCgpa: marksOf(body),
  };
}

/** Each field for itself; what is missing or unclear is `null` or not set. */
export const degreeFields = (lines: readonly string[]) =>
  lockerDegreeFields(lines) ?? fieldsIn(lines);

const fieldsIn = (lines: readonly string[]) => ({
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

type Completion = 'CONFERRED' | 'FINAL_YEAR_PASSED' | 'NOT_COMPLETED';
function completionOf(printed: readonly string[], degree: string): Completion | null {
  const isLocker = lockerDegreeFields(printed) !== undefined;
  // The notes of DigiLocker speak of certificates in general.
  const lines = isLocker ? bodyLines(printed) : printed;
  // The small print of a marksheet can speak of the degree, so a marksheet never confers one.
  if (lines.some((l) => SHEET.test(l))) {
    const outcome = outcomeOf(lines);
    if (!isFinal(lines, degree) || !outcome || outcome === 'OTHER') return null;
    return outcome === 'PASS' ? 'FINAL_YEAR_PASSED' : 'NOT_COMPLETED';
  }
  const text = lines.join(' ');
  return (isLocker || CONFERRED.test(text)) && !NOT_YET.test(text) ? 'CONFERRED' : null;
}

/** Why these lines make no degree credential. */
export function degreeProblems(lines: readonly string[]): Incomplete[] {
  const read = degreeFields(lines);
  const missing: Incomplete[] = [
    ...(read.studentName ? [] : (['NAME'] as const)),
    ...(read.institutionName ? [] : (['UNIVERSITY'] as const)),
    ...(read.degreeName ? [] : (['DEGREE'] as const)),
    ...(read.graduationYear ? [] : (['YEAR'] as const)),
    ...(read.percentageOrCgpa === null ? (['MARKS'] as const) : []),
  ];
  const isClear = missing.length > 0 || completionOf(lines, read.degreeName!) !== null;
  return isClear ? missing : ['AWARD'];
}

export const readDegree: DocumentReader = (lines) => {
  const { percentageOrCgpa, ...fields } = degreeFields(lines);
  const { institutionName, degreeName: degree } = fields;
  if (!institutionName || !degree) return null;
  const completionStatus = completionOf(lines, degree);
  if (!completionStatus) return null;

  const parsed = CLAIM_SCHEMAS[VCT.DEGREE_CERTIFICATE].safeParse({
    degreeAwarded: completionStatus === 'CONFERRED',
    completionStatus,
    ...fields,
    ...(percentageOrCgpa === undefined ? {} : { percentageOrCgpa }),
  });
  return parsed.success ? { vct: VCT.DEGREE_CERTIFICATE, claims: parsed.data } : null;
};
