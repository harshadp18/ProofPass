/** Kinds of papers. An income certificate gives only its kind, nothing that it says. */
import { VCT } from '@proofpass/core';
import type { ReadDocument } from './document';
import { boardOf, examOf } from './marksheet';

/**
 * Fixed names, because a free heading could contain personal data. The first heading of the page that
 * is in this list decides, so a document that only mentions another one keeps its own name.
 */
const TYPES: readonly [RegExp, string][] = [
  [/\blearner['’]?s?\W+(?:driving )?licen[cs]e\b/i, "Learner's licence"],
  [/\bdriving licen[cs]e\b/i, 'Driving licence'],
  [/\bincome certificate\b|\bcertificate of income\b/i, 'Income certificate'],
  [/\b(?:caste|community) certificate\b/i, 'Caste certificate'],
  [/\b(?:domicile|residen(?:ce|tial)) certificate\b/i, 'Domicile certificate'],
  [/\bbirth certificate\b|\bcertificate of birth\b/i, 'Birth certificate'],
  [/\bdeath certificate\b|\bcertificate of death\b/i, 'Death certificate'],
  [/\bmarriage certificate\b|\bcertificate of marriage\b/i, 'Marriage certificate'],
  [/\bdisability certificate\b/i, 'Disability certificate'],
  [/\bmigration certificate\b/i, 'Migration certificate'],
  [/\b(?:transfer|leaving) certificate\b/i, 'School leaving certificate'],
  [/\bprovisional\b.*\bcertificate\b/i, 'Provisional degree certificate'],
  [/\bconvocation\b|\bdegree certificate\b/i, 'Degree certificate'],
  [/\b(?:skill|training|course completion) certificate\b/i, 'Training certificate'],
  [/\bvaccination certificate\b|\bcertificate for covid/i, 'Vaccination certificate'],
  [/\b(?:certificate of registration|registration certificate)\b/i, 'Registration certificate'],
  [/\binsurance\b.*\b(?:policy|certificate)\b|\bpolicy schedule\b/i, 'Insurance policy'],
  [/\bration card\b/i, 'Ration card'],
  [/\bpermanent account number\b|\bPAN (?:card|verification)\b/i, 'PAN record'],
  [/\belector(?:al)?\b.*\b(?:photo|identity)\b|\bvoter id\b/i, 'Voter ID'],
  [/\b(?:admit card|hall ticket)\b/i, 'Admit card'],
  [/\b(?:unique identification authority of india|aadhaar card|e-aadhaar)\b/i, 'Aadhaar'],
  [
    /\b(?:statement of marks|marks? ?sheet|marks? statement|grade (?:sheet|card)|passing certificate)\b/i,
    'Marksheet',
  ],
];
/** Headings are short; a sentence that mentions a document is not one. */
const HEADING_LENGTH = 80;

export function typeOf(lines: readonly string[]): string {
  for (const line of lines) {
    if (line.length > HEADING_LENGTH) continue;
    const type = TYPES.find(([pattern]) => pattern.test(line))?.[1];
    if (type !== 'Marksheet') {
      if (type) return type;
      continue;
    }
    const level = boardOf(lines) && examOf(lines)?.level;
    return level ? `Class ${level === 'CLASS_12' ? 12 : 10} marksheet` : 'Marksheet';
  }
  return 'Other document';
}

/** Papers with facts that ProofPass reads. When it cannot, they are "Signed documents" (DV-69). */
const READ = /marksheet|degree|^Driving licence$|^Other document$/i;

/** A paper of a document locker that has no facts for ProofPass: its kind is all there is to say. */
export function lockerDocument(
  lines: readonly string[],
  issuingAuthority: string,
): ReadDocument | null {
  const documentType = typeOf(lines);
  if (READ.test(documentType)) return null;
  return {
    vct: VCT.DIGILOCKER_DOCUMENT,
    claims: { documentVerified: true, documentType, issuingAuthority },
  };
}
