/** Fields of a marksheet → credential claims (SPEC §5.14.4). */
import { CLAIM_SCHEMAS, VCT, type ClaimsOf } from '@proofpass/core';
import type { RawMarksheet } from './profiles/profile';

export type MarksheetClaims = ClaimsOf<typeof VCT.MARKSHEET>;

const clean = (s: string | null) => s?.replace(/\s+/g, ' ').trim();

/** `null` when a required value is missing or malformed: ProofPass does not guess. */
export function toMarksheetClaims(raw: RawMarksheet): MarksheetClaims | null {
  if (!raw.result || !/^\d{4}$/.test(raw.passingYear ?? '')) return null;
  const resultStatus = raw.result === 'PASS' || raw.result === 'FAIL' ? raw.result : 'OTHER';
  const passed = resultStatus === 'PASS';
  const parsed = CLAIM_SCHEMAS[VCT.MARKSHEET].safeParse({
    passedClass12: raw.examLevel === 'CLASS_12' && passed,
    graduationVerified: raw.examLevel === 'DEGREE' && passed,
    studentName: clean(raw.studentName),
    institutionOrBoard: raw.institutionOrBoard,
    examTitle: clean(raw.examTitle),
    passingYear: Number(raw.passingYear),
    resultStatus,
    ...(raw.percentageOrCgpa === undefined ? {} : { percentageOrCgpa: raw.percentageOrCgpa }),
  });
  return parsed.success ? parsed.data : null;
}
