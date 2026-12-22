/** Layout of the generated test marksheets (`scripts/marksheet-pdf.ts`). */
import { field, type ExamLevel, type Profile } from './profile';

const LEVELS: Record<string, ExamLevel> = {
  'Higher Secondary Certificate (Class XII)': 'CLASS_12',
  'Secondary School Certificate (Class X)': 'CLASS_10',
  'Bachelor of Science': 'DEGREE',
};

export const demoBoard: Profile = {
  id: 'demo-board',
  signerIds: ['demo-board'],
  matches: (text) => /^Demo State Board\nStatement of Marks$/m.test(text),
  extract(text) {
    const examTitle = field(text, 'Examination') ?? null;
    return {
      studentName: field(text, 'Name') ?? null,
      institutionOrBoard: 'Demo State Board',
      examTitle,
      examLevel: LEVELS[examTitle ?? ''] ?? 'OTHER',
      passingYear: field(text, 'Year of passing') ?? null,
      result: field(text, 'Result') ?? null,
      percentageOrCgpa: field(text, 'Percentage'),
    };
  },
};
