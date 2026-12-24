/** Rows of a page from the places of its text. No code of a server: the wallet uses it too (DV-74). */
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

export interface Piece extends Cell {
  y: number;
  size: number;
}
/** Parts of the height of a letter. */
const SAME_ROW = 0.5;
const SAME_WORD = 0.15;
const SAME_CELL = 1;

export function toRows(pieces: Piece[], page: number): Row[] {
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

export const linesOfRows = (rows: readonly Row[]): string[] =>
  rows.map((r) => r.cells.map((c) => c.text).join(' ')).filter(Boolean);

/** What pdf.js gives for one piece of text. */
interface TextItem {
  str: string;
  hasEOL: boolean;
  transform: number[];
  width: number;
  height: number;
}

/** Collects the pages of a document. `add` returns `false` when the text is too long. */
export function pageCollector() {
  const text: PageText = { raw: '', rows: [] };
  let page = 0;
  return {
    text,
    add(items: readonly object[]): boolean {
      const pieces: Piece[] = [];
      for (const item of items) {
        if (!('str' in item)) continue;
        const { str, hasEOL, transform, width, height } = item as TextItem;
        text.raw += str + (hasEOL ? '\n' : '');
        if (text.raw.length > MAX_TEXT) return false;
        const [a, b, , , x, y] = transform;
        // Text at an angle is a watermark or a stamp.
        if (!str.trim() || Math.abs(b!) > 0.01 * Math.abs(a!)) continue;
        pieces.push({ text: str, x: x!, end: x! + width, y: y!, size: height || Math.abs(a!) });
      }
      text.raw += '\n';
      text.rows.push(...toRows(pieces, ++page));
      return true;
    },
  };
}
