/**
 * Text of a marksheet without its values, to write a layout from (TA-13). Only words that every
 * marksheet of a board has are kept. Digits become 9, a result word becomes <result>, and any other
 * word becomes xxx, whatever its length.
 */
const KEPT = new Set(
  `a and at by for from in is no not number of on or per s sr the this to with
  academic annual authority awarded birth board candidate central centre certificate certified cgpa
  class code controller council course date degree department diploma digilocker digital digitally
  distinction division document education electronically enrolment enrollment examination examinations
  exam external father fathers figures final following generated grade grades grand
  guardian guardians has having held her higher his india internal intermediate issue issued
  kendriya madhyamik mark marks marksheet max maximum medium min minimum mother mothers name
  obtained online out passing percentage percentile place practical programme registrar registration
  reg regular remarks result roll s/o school sciences score scored seat secondary secretary semester
  senior serial session sgpa shiksha signature signed sl sheet standard state statement status
  stream student subject subjects sub supplementary theory total university valid verified verify
  website whole words xii xth xiith 10th 12th x year`.split(/\s+/),
);
const RESULT =
  /^(pass|passed|fail|failed|compartment|qualified|promoted|absent|withheld|distinction)$/;

export const maskText = (text: string): string =>
  text.replace(/[\p{L}\p{M}\d]+/gu, (word) => {
    const plain = word.toLowerCase();
    if (RESULT.test(plain)) return '<result>';
    if (KEPT.has(plain)) return word;
    return /^\d+$/.test(word) ? '9'.repeat(word.length) : 'xxx';
  });
