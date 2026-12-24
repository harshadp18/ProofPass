/** Text layer of a verified PDF (SPEC §5.14.4). No OCR: a scan has no text. */
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
// Registers the worker code in this thread, so pdf.js loads no file by name at run time.
import 'pdfjs-dist/legacy/build/pdf.worker.mjs';

export const MAX_PAGES = 10;
export const MAX_TEXT = 200_000;

/** Text that stands together on the page. `x` to `end` is its width, in points. */
export interface Cell {
  text: string;
  x: number;
  end: number;
}
export interface Row {
  cells: Cell[];
  /** Height of the row on its page; it falls from the top to the bottom. */
  y: number;
  size: number;
  page: number;
}
export interface PageText {
  /** In the order of the file, which can be any order. */
  raw: string;
  /** As a person reads the page: from the top to the bottom, from the left to the right. */
  rows: Row[];
}

interface Piece extends Cell {
  y: number;
  size: number;
}
/** Parts of the height of a letter. */
const SAME_ROW = 0.5;
const SAME_WORD = 0.15;
const SAME_CELL = 1;

function toRows(pieces: Piece[], page: number): Row[] {
  const rows: (Row & { pieces: Piece[] })[] = [];
  for (const piece of [...pieces].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && Math.abs(row.y - piece.y) <= SAME_ROW * Math.min(row.size, piece.size))
      row.pieces.push(piece);
    else rows.push({ cells: [], pieces: [piece], y: piece.y, size: piece.size, page });
  }
  return rows.map(({ pieces: found, ...row }) => {
    for (const { text, x, end, size } of found.sort((a, b) => a.x - b.x)) {
      const cell = row.cells.at(-1);
      const gap = cell ? (x - cell.end) / size : Infinity;
      if (cell && gap < SAME_CELL) {
        cell.text += (gap < SAME_WORD ? '' : ' ') + text;
        cell.end = Math.max(cell.end, end);
      } else row.cells.push({ text, x, end });
    }
    for (const cell of row.cells)
      cell.text = cell.text.normalize('NFKC').replace(/\s+/g, ' ').trim();
    return { ...row, cells: row.cells.filter((c) => c.text) };
  });
}

/** Text of all pages, or `null` when the file is too long or cannot be read. */
export async function readPages(pdf: Uint8Array): Promise<PageText | null> {
  const task = getDocument({
    // pdf.js takes over the buffer that it gets.
    data: new Uint8Array(pdf),
    disableFontFace: true,
    stopAtErrors: true,
    verbosity: VerbosityLevel.ERRORS,
  });
  try {
    const document = await task.promise;
    if (document.numPages > MAX_PAGES) return null;
    let raw = '';
    const rows: Row[] = [];
    for (let n = 1; n <= document.numPages; n++) {
      const page = await document.getPage(n);
      const { items } = await page.getTextContent();
      const pieces: Piece[] = [];
      for (const item of items) {
        if (!('str' in item)) continue;
        raw += item.str + (item.hasEOL ? '\n' : '');
        if (raw.length > MAX_TEXT) return null;
        const [a, b, , , x, y] = item.transform as number[];
        // Text at an angle is a watermark or a stamp.
        if (!item.str.trim() || Math.abs(b!) > 0.01 * Math.abs(a!)) continue;
        const size = item.height || Math.abs(a!);
        pieces.push({ text: item.str, x: x!, end: x! + item.width, y: y!, size });
      }
      raw += '\n';
      rows.push(...toRows(pieces, n));
    }
    return { raw, rows };
  } catch {
    return null;
  } finally {
    await task.destroy();
  }
}

export const linesOfRows = (rows: readonly Row[]): string[] =>
  rows.map((r) => r.cells.map((c) => c.text).join(' ')).filter(Boolean);

/** Text in the order of the file, for `scripts/`. */
export const extractText = async (pdf: Uint8Array): Promise<string | null> =>
  (await readPages(pdf))?.raw ?? null;
