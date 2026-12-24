/**
 * The heading of a paper that is not in the list of `generic.ts`. A heading can contain the name of a
 * person, so it counts only when every word of it is in this list. Any other heading is not repeated.
 */
const KINDS =
  'certificate card licence license permit pass letter statement report record receipt order policy sheet passbook diploma extract slip bond deed'.split(
    ' ',
  );
const WORDS = new Set([
  ...KINDS,
  ...'a and by for from in of on or the to under with'.split(' '),
  ...'academic account achievement age agricultural agriculture allotment appointment appreciation apprentice apprenticeship arms award bank bonafide bona fide building business caste category central character child citizen civil class college commerce community company completion conduct connection consolidated consumer control cooperative course creamy credit crop death department development digital disability domicile driving duplicate duty earnings economically education educational electricity eligibility employee employment enrolment equivalence establishment examination excellence exemption experience factory family farmer fire fitness food freedom fighter gas gazette general government grade health heir higher holding house identity immunisation immunization income industrial industry inspection institute insurance integrated internship joining labour land leaving legal length licence life loan marks medical membership merit migration minority mobility motor municipal national nationality nativity noc non nursing objection occupancy participation partnership payment pension performance permission pharmacy police pollution possession post professional proficiency property provident provisional public qualification railway recognition registration relieving renewal rent residence rural safety salary sanction scholarship school scheme secondary section semester senior service shop skill social society solvency special sports state student study supply survivor tax technical test trade trainee training transfer transport travel tribe universal university upper urban use vaccination vehicle verification vocational voter water weaker welfare widow work worker working years youth'.split(
    ' ',
  ),
]);
/** Written in capitals in every heading. */
const SHORT = new Set('EWS OBC SC ST NCL SEBC ITI NCC NSS NOC PUC UAN ESIC EPFO'.split(' '));

/** For example "Senior citizen card"; `null` when no heading is made of known words only. */
export function plainTitle(lines: readonly string[]): string | null {
  for (const line of lines.slice(0, 12)) {
    if (line.length > 80 || !/^[\p{L} /()&-]+$/u.test(line)) continue;
    const words = line
      .replace(/[/()&-]+/g, ' ')
      .trim()
      .split(/\s+/);
    if (words.length < 2 || words.length > 9) continue;
    if (!words.some((w) => KINDS.includes(w.toLowerCase()))) continue;
    if (!words.every((w) => WORDS.has(w.toLowerCase()) || SHORT.has(w.toUpperCase()))) continue;
    const text = words
      .map((w) => (SHORT.has(w.toUpperCase()) ? w.toUpperCase() : w.toLowerCase()))
      .join(' ');
    return text[0]!.toUpperCase() + text.slice(1);
  }
  return null;
}
