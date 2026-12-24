/** TA-36: a picture only fills a form, unclear fields stay empty, and identity numbers become dots (DV-75). */
import { describe, expect, it } from 'vitest';
import { DEGREE, INCOME, LICENCE, MARKSHEET_10 } from '../scripts/locker-pages';
import { maskNumbers, pageOfWords, scannedPaper, type ScannedWord } from '../src/browser';
import { repairHeadings } from '../src/documents/headings';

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

describe('TA-44 what the recognition got wrong', () => {
  it('is put right only in fixed headings and labels', () => {
    for (const [read, printed] of [
      [
        'Maharashtra State Board 0f Secondary and Hlgher Secondary Educatlon, Pune',
        'Maharashtra State Board of Secondary and Higher Secondary Education, Pune',
      ],
      ['HIGHER SEC0NDARY CERTIF1CATE EXAMINATION', 'Higher Secondary Certificate Examination'],
      ['HIGHERSECONDARY CERTIFICATE EXAMINATION', 'Higher Secondary Certificate Examination'],
      ['HlGHERSECONDARYCERTlFICATE EXAMlNATI0N', 'Higher Secondary Certificate Examination'],
      ['STATEMENT 0F MARKS', 'Statement of Marks'],
      ["CANDIDATE'S FULI NAME : Exampel Ho1der", "Candidate's Full Name : Exampel Ho1der"],
      ['Percentaqe 81.5O', 'Percentage 81.5O'],
    ] as const)
      expect(repairHeadings(read)).toBe(printed);
    // What is right stays as it is printed, and one examination never becomes another.
    for (const text of [
      'HIGHER SECONDARY CERTIFICATE EXAMINATION',
      'SECONDARY SCHOOL CERTIFICATE EXAMINATION',
      'HIGHER SECONDARY SCHOOL CERTIFICATE EXAMINATION',
      'Rajasthan Board of Secondary Education',
      'Kerala Board of Higher Secondary Education',
      'Telangana State Board of Secondary and Higher Secondary Education',
      'University of Madras',
      'Example Holder',
      'Result: PASS',
      'FEBRUARY 2025',
      '',
    ])
      expect(repairHeadings(text)).toBe(text);
  });
  it('does not stop the fields from being read', () => {
    const read = HSC.map((l) =>
      l
        .replace('Board of', 'Board 0f')
        .replace('CERTIFICATE', 'CERTIFlCATE')
        .replace('FULL', 'FULI'),
    );
    expect(scan(read)).toEqual(scan(HSC));
  });
  it('and lost spaces come back in the name of a board, but never in a name', () => {
    const read = scan([
      '| Demo State Board ofHigherSecondary Education || |',
      ...HSC.slice(1).map((l) => l.replace('Example Holder', 'Example McHolder')),
    ]);
    const values = Object.fromEntries(read.fields.map((f) => [f.label, f.value]));
    expect(values.Board).toBe('Demo State Board of Higher Secondary Education');
    expect(values.Name).toBe('Example McHolder');
    expect(read.type).toBe('Class 12 marksheet');
  });
  it('and without a readable heading the labelled values stay', () => {
    const read = scan(HSC.map((l) => l.replace('HIGHER SECONDARY CERTIFICATE EXAM', '~ ~')));
    const values = Object.fromEntries(read.fields.map((f) => [f.label, f.value]));
    expect(values).toMatchObject({
      Name: 'Example Holder',
      Exam: '',
      Year: '2025',
      Result: 'PASS',
      'Percentage or CGPA': '81.50%',
    });
  });
  it('a page without a known heading becomes a marksheet only when the holder says so', () => {
    const page = ['Example Holder', 'some words of a page', 'Result: PASS'];
    const asked = scannedPaper(pageOfWords(wordsOf(page)), AT, true);
    expect(asked).toMatchObject({ kind: 'UNKNOWN', type: 'Marksheet' });
    expect(asked.fields.map((f) => [f.label, f.value])).toEqual([
      ['Name', ''],
      ['Board', ''],
      ['Exam', ''],
      ['Year', ''],
      ['Result', 'PASS'],
      ['Percentage or CGPA', ''],
    ]);
    expect(scan(page)).toEqual({
      kind: 'UNKNOWN',
      type: 'Other document',
      fields: [{ label: 'Name', value: '' }],
    });
    // The holder can't make another paper a marksheet, and an Aadhaar stays one.
    expect(scannedPaper(pageOfWords(wordsOf(INCOME)), AT, true).type).toBe('Income certificate');
    expect(scannedPaper(pageOfWords(wordsOf(['Mera Aadhaar, Meri Pehchaan'])), AT, true).kind).toBe(
      'AADHAAR',
    );
  });
});
