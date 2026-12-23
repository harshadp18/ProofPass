/** One document layout (SPEC §5.14.4 item 2). */
export type ExamLevel = 'CLASS_10' | 'CLASS_12' | 'DEGREE' | 'OTHER';

/** Text as printed; `null` when a field is missing or appears twice. */
export interface RawMarksheet {
  studentName: string | null;
  institutionOrBoard: string;
  examTitle: string | null;
  /** From the profile, never from free text. */
  examLevel: ExamLevel;
  passingYear: string | null;
  result: string | null;
  /** `undefined`: the document has no such line. */
  percentageOrCgpa: string | null | undefined;
  /** Read from the page, but never part of the credential: its claims are fixed (SPEC §5.14.4). */
  details?: {
    stream: string | null;
    seatNumber: string | null;
    totalMarks: { maximum: number; obtained: number } | null;
  };
}

export interface Profile {
  id: string;
  /** Entries of `trust/signers.ts` that use this layout. */
  signerIds: readonly string[];
  matches(text: string): boolean;
  extract(text: string): RawMarksheet;
}

/** Value of the only line `Label: value`. */
export function field(text: string, label: string): string | null | undefined {
  const lines = [...text.matchAll(new RegExp(`^${label}:[ \\t]*(.*)$`, 'gm'))];
  if (lines.length === 0) return undefined;
  return lines.length === 1 ? lines[0]![1]!.trim() : null;
}
