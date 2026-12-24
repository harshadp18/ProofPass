/**
 * Finds the value of a printed label by its place on the page (SPEC §5.14.4): behind the label, in the
 * next cell of its row, or below it. The next known label always ends the search.
 */
import type { Row } from '../marksheet/rows';
import { personName } from './lines';

/** Every label of a family of documents; only some of them are read. */
export type Labels = Record<string, RegExp>;

export interface Part {
  /** `null`: text in front of the first label of its cell. */
  label: string | null;
  text: string;
  x: number;
  end: number;
  /** About where the text behind the label starts: a cell has one width for all its letters. */
  textX: number;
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
    const part = (label: string | null, from: number, start: number, to: number): Part => {
      const behind = cell.text.slice(start, to);
      const text = behind.replace(/^[\s:=–-]+|\s+$/g, '').trim();
      return {
        label,
        text,
        x: cell.x + from * width,
        end: cell.x + to * width,
        textX:
          cell.x +
          (start + behind.length - behind.trimStart().replace(/^[\s:=–-]+/, '').length) * width,
      };
    };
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
  /** Where it was found, to look for a second line of it: its row, and where that line can start. */
  row: number;
  from: number;
  to: number;
}
/** Points. */
const ALIGNED = 4;
const ABOUT = 14;
const at = (x: number) => ({ from: x - ALIGNED, to: x + ALIGNED });

/** One value for each place where the label is printed; places without a value are left out. */
export function valuesAt(rows: readonly PartRow[], label: string): Value[] {
  return rows.flatMap((row, r) =>
    row.parts.flatMap((part, i): Value[] => {
      if (part.label !== label) return [];
      if (part.text && !REMARK.test(part.text))
        // Below the label or below the text, whose place is not exact.
        return [{ text: part.text, row: r, from: part.x - ALIGNED, to: part.textX + ABOUT }];
      const next = row.parts[i + 1];
      if (next?.label === null && next.text && !REMARK.test(next.text))
        return [{ text: next.text, row: r, ...at(next.x) }];
      for (let below = r + 1; below <= r + ROWS_BELOW && below < rows.length; below++) {
        if (!isNear(row, rows[below]!)) return [];
        const under = rows[below]!.parts.filter((p) => overlaps(p, part));
        const value = under.find((p) => p.label === null && p.text && !REMARK.test(p.text));
        if (value) return [{ text: value.text, row: below, ...at(value.x) }];
        // Another label stands there, so this one has no value.
        if (under.some((p) => p.label !== null)) return [];
      }
      return [];
    }),
  );
}

/** A long name goes on in the next line, at the same place, in a row without any label. */
export function wholeName(value: Value, rows: readonly PartRow[]): string | null {
  const first = personName(value.text);
  const row = rows[value.row]!;
  const next = rows[value.row + 1];
  const below = next && isNear(row, next) && next.parts.length === 1 ? next.parts[0]! : null;
  const isMore = below?.label === null && below.x > value.from && below.x < value.to;
  const more = isMore ? personName(below.text) : null;
  return first && more ? `${first} ${more}` : first;
}
