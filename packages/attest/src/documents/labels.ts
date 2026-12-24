/**
 * Finds the value of a printed label by its place on the page (SPEC §5.14.4): behind the label, in the
 * next cell of its row, or below it. The next known label always ends the search.
 */
import type { Row } from '../marksheet/rows';

/** Every label of a family of documents; only some of them are read. */
export type Labels = Record<string, RegExp>;

export interface Part {
  /** `null`: text in front of the first label of its cell. */
  label: string | null;
  text: string;
  x: number;
  end: number;
}

/** Cuts the cells of a row at the labels: `Percentage : 81.50 Result : PASS` has two parts. */
export function partsOf(row: Row, labels: Labels): Part[] {
  return row.cells.flatMap((cell) => {
    const found = Object.entries(labels)
      .flatMap(([label, pattern]) =>
        [...cell.text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern.source})`, 'giu'))].map(
          (m) => ({ label, from: m.index, to: m.index + m[0].length }),
        ),
      )
      // The longest label at a place counts: "Mother's Name" is not "Name".
      .sort((a, b) => a.from - b.from || b.to - a.to)
      .reduce<{ label: string; from: number; to: number }[]>(
        (kept, l) => (l.from < (kept.at(-1)?.to ?? 0) ? kept : [...kept, l]),
        [],
      );
    const width = (cell.end - cell.x) / Math.max(cell.text.length, 1);
    const part = (label: string | null, from: number, start: number, to: number): Part => ({
      label,
      text: cell.text
        .slice(start, to)
        .replace(/^[\s:=–-]+|\s+$/g, '')
        .trim(),
      x: cell.x + from * width,
      end: cell.x + to * width,
    });
    const first = found[0]?.from ?? cell.text.length;
    return [
      ...(first > 0 ? [part(null, 0, 0, first)] : []),
      ...found.map((l, i) => part(l.label, l.from, l.to, found[i + 1]?.from ?? cell.text.length)),
    ];
  });
}

const REMARK = /^\([^)]*\)$/;
/** How far below a label its value can be: in rows, and in heights of a letter. */
const ROWS_BELOW = 3;
const DISTANCE = 4;

export type PartRow = Pick<Row, 'y' | 'size' | 'page'> & { parts: Part[] };
export const partRows = (rows: readonly Row[], labels: Labels): PartRow[] =>
  rows.map((row) => ({ y: row.y, size: row.size, page: row.page, parts: partsOf(row, labels) }));
const isNear = (label: PartRow, row: PartRow) =>
  row.page === label.page && label.y - row.y <= DISTANCE * label.size;

const overlaps = (a: Part, b: Part) => a.x < b.end && b.x < a.end;

export interface Value {
  text: string;
  /** Where it was found, to look for a second line of it. */
  row: number;
  x: number;
}

/** One value for each place where the label is printed; places without a value are left out. */
export function valuesAt(rows: readonly PartRow[], label: string): Value[] {
  return rows.flatMap((row, r) =>
    row.parts.flatMap((part, i): Value[] => {
      if (part.label !== label) return [];
      if (part.text && !REMARK.test(part.text)) return [{ text: part.text, row: r, x: part.x }];
      const next = row.parts[i + 1];
      if (next?.label === null && next.text && !REMARK.test(next.text))
        return [{ text: next.text, row: r, x: next.x }];
      for (let below = r + 1; below <= r + ROWS_BELOW && below < rows.length; below++) {
        if (!isNear(row, rows[below]!)) return [];
        const under = rows[below]!.parts.filter((p) => overlaps(p, part));
        const value = under.find((p) => p.label === null && p.text && !REMARK.test(p.text));
        if (value) return [{ text: value.text, row: below, x: value.x }];
        // Another label stands there, so this one has no value.
        if (under.some((p) => p.label !== null)) return [];
      }
      return [];
    }),
  );
}
