/** TA-36: a picture only fills a form, unclear fields stay empty, and identity numbers become dots (DV-75). */
import { describe, expect, it } from 'vitest';
import { DEGREE, INCOME, LICENCE, MARKSHEET_10 } from '../scripts/locker-pages';
import { maskNumbers, pageOfWords, scannedPaper, type ScannedWord } from '../src/browser';

const AT = new Date('2026-12-24T12:00:00Z');
const HSC = [
  'Maharashtra State Board of Secondary and Higher Secondary Education, Pune',
  'HIGHER SECONDARY CERTIFICATE EXAMINATION',
  'FEBRUARY 2025',
  'STATEMENT OF MARKS',
  "CANDIDATE'S FULL NAME: Example Holder",
  'Percentage: 81.50',
  'Result: PASS',
];
/** Lines of words with the places that the recognition gives: pixels from the top left corner. */
const wordsOf = (lines: readonly string[]): ScannedWord[] =>
  lines.flatMap((line, row) => {
    let left = 100;
    return line.split(' ').map((text) => {
      const word = { text, left, right: left + text.length * 12, bottom: 100 + row * 60, size: 24 };
      left = word.right + 10;
      return word;
    });
  });
const scan = (lines: readonly string[]) => scannedPaper(pageOfWords(wordsOf(lines)), AT);
const valuesOf = (lines: readonly string[]) =>
  Object.fromEntries(scan(lines).fields.map((f) => [f.label, f.value]));

describe('TA-36 the fields of a picture', () => {
  it('come from the label profiles of the PDF', () => {
    expect(scan(HSC)).toMatchObject({ kind: 'MARKSHEET', type: 'Class 12 marksheet' });
    expect(valuesOf(HSC)).toMatchObject({
      Name: 'Example Holder',
      Year: '2025',
      Result: 'PASS',
      'Percentage or CGPA': '81.50%',
    });
    expect(valuesOf(HSC).Board).toMatch(/^Maharashtra State Board/);
    for (const [page, kind] of [
      [MARKSHEET_10, 'MARKSHEET'],
      [DEGREE, 'DEGREE'],
      [LICENCE, 'LICENCE'],
    ] as const) {
      const paper = scan(page);
      expect(paper.kind).toBe(kind);
      expect(paper.fields.find((f) => f.label === 'Name')?.value).toMatch(/Demo Holder/);
    }
    // Only its kind: the sentence with the name and the amount is not a label.
    expect(scan(INCOME)).toEqual({
      kind: 'LISTED',
      type: 'Income certificate',
      fields: [{ label: 'Name', value: '' }],
    });
  });
  it('are empty when unclear, and the others stay', () => {
    const values = valuesOf(HSC.filter((l) => !/Percentage|Result|NAME/.test(l)));
    expect(values).toMatchObject({ Name: '', Result: '', 'Percentage or CGPA': '', Year: '2025' });
    expect(valuesOf(HSC.slice(1)).Board).toBe('');
  });
  it('of a licence never hold its number', () => {
    expect(scan(LICENCE).fields.map((f) => f.label)).toEqual(['Name', 'Valid until']);
  });
  it('are not made for a picture without a known heading', () => {
    expect(scan(['A holiday', 'photo']).kind).toBe('UNKNOWN');
    expect(scan([]).kind).toBe('UNKNOWN');
  });
  it('are not made for an Aadhaar card, even when a label is lost', () => {
    for (const lines of [
      ['Government of India', 'Example Holder', 'DOB: 01/01/2000', 'MALE', '0000 0000 0000'],
      ['Government of India', 'Example Holder', '0000 0000 0000'],
      ['Example Holder', 'DOB: 01/01/2000', '0000 0000 0000'],
      ['Unique Identification Authority of India', 'Example Holder'],
      ['Mera Aadhaar, Meri Pehchaan'],
    ])
      expect([lines, scan(lines)]).toEqual([
        lines,
        { kind: 'AADHAAR', type: 'Aadhaar', fields: [] },
      ]);
    // A marksheet may mention such a number; it is not one of the fields.
    const mention = scan([...HSC, 'Aadhaar No: 0000 0000 0000']);
    expect(mention.kind).toBe('MARKSHEET');
    expect(JSON.stringify(mention)).not.toContain('0000');
  });
});

describe('TA-36 identity numbers become dots', () => {
  it('a 12-digit number in every grouping, and longer ones', () => {
    for (const number of [
      '000011112222',
      '0000 1111 2222',
      '0000-1111-2222',
      '0000  1111  2222',
      '00 0011 11 2222',
      '0000 1111 2222 3333',
      '०००० ११११ २२२२',
      'OO00 l111 2222',
    ]) {
      const masked = maskNumbers(`Holder ${number} end`);
      expect([number, masked]).toEqual([number, expect.stringMatching(/^Holder •{12,16} end$/)]);
    }
  });
  it('a PAN', () => {
    for (const pan of ['ABCDE1234F', 'abcde1234f', 'ABCDE 1234 F', 'ABCDE12O4F'])
      expect(maskNumbers(`Example ${pan}`)).toBe(`Example ${'•'.repeat(10)}`);
  });
  it('and nothing else', () => {
    for (const text of [
      'Example Holder',
      '81.50%',
      '2025',
      '2041-08-14',
      'FEBRUARY 2025',
      'Bachelor of Engineering in Computer Engineering',
      'Maharashtra State Board of Secondary and Higher Secondary Education, Pune',
      'Goodwill Bells',
    ])
      expect(maskNumbers(text)).toBe(text);
  });
});
