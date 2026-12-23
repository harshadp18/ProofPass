/**
 * Statement of Marks of the Higher Secondary Certificate (class 12) of a State Board, as DigiLocker
 * generates it. Written from the masked text of a genuine file (TA-13). Labels and values share
 * lines there, so each pattern covers a whole line.
 */
import type { Profile } from './profile';

const BOARD =
  /^(\p{L}+(?: \p{L}+)? State Board of Secondary and Higher Secondary Education)(?:, ?\p{L}+)?$/gmu;
const EXAM = /^HIGHER SECONDARY CERTIFICATE EXAMINATION\n(?:\p{L}+[ /-]*){1,3}(\d{4})$/gmu;
const TITLE = /^Statement of Marks$/gm;
const STREAM_AND_SEAT = /^Stream ?:? ?(\S.*?) Seat No\.? ?:? ?(\S+)$/gm;
/** The candidate stands before the label of the next field; the name after it is the mother's. */
const NAME =
  /^Candidate['’]s \p{L}+ Name\n\([^)\n]*\)\n([\p{L}\p{M}.'’ -]+) Candidate['’]s Mother['’]s Name(?: .*)?$/gmu;
const TOTAL = /^TOTAL\nMARKS (\d{2,4}) (\d{1,4})(?: .*)?$/gm;
const OUTCOME = /^Percentage ?: ?(\S*) ?Result ?: ?(\p{L}+)$/gmu;

const RESULTS: Record<string, string> = { PASSED: 'PASS', FAILED: 'FAIL' };

/** Groups of the only match; `null` when the line is missing or appears twice. */
function only(text: string, pattern: RegExp): string[] | null {
  const found = [...text.matchAll(pattern)];
  return found.length === 1 ? found[0]!.slice(1) : null;
}
const tidy = (text: string) =>
  text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

/** A failed candidate has dashes, or nothing, instead of a number. */
function percentageOf(printed: string | undefined): string | null | undefined {
  if (printed === undefined) return null;
  if (/^[-–—]*$/.test(printed)) return undefined;
  return /^\d{1,3}(\.\d{1,2})?%?$/.test(printed) ? `${printed.replace('%', '')}%` : null;
}

export const digilockerHsc: Profile = {
  id: 'digilocker-hsc',
  signerIds: ['digilocker'],
  matches(text) {
    const page = tidy(text);
    return [BOARD, EXAM, TITLE].every((pattern) => only(page, pattern));
  },
  extract(text) {
    const page = tidy(text);
    const outcome = only(page, OUTCOME);
    const result = outcome?.[1]?.toUpperCase();
    const [stream, seatNumber] = only(page, STREAM_AND_SEAT) ?? [];
    const total = only(page, TOTAL)?.map(Number);
    return {
      studentName: only(page, NAME)?.[0] ?? null,
      institutionOrBoard: only(page, BOARD)?.[0] ?? '',
      examTitle: 'Higher Secondary Certificate Examination',
      examLevel: 'CLASS_12',
      passingYear: only(page, EXAM)?.[0] ?? null,
      result: result ? (RESULTS[result] ?? result) : null,
      percentageOrCgpa: percentageOf(outcome?.[0]),
      details: {
        stream: stream ?? null,
        seatNumber: seatNumber ?? null,
        totalMarks: total ? { maximum: total[0]!, obtained: total[1]! } : null,
      },
    };
  },
};
