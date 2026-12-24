/**
 * Where the page is in a photo, and how it is turned (DV-79). The text recognition reads straight lines
 * only, and a phone rarely takes them. Pure: it works on grey values, and it reads nothing.
 */
export interface Grey {
  /** One byte per pixel, row by row. */
  data: Uint8Array;
  width: number;
  height: number;
}
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PageShape {
  box: Box;
  /** The lines go up or down, so the page needs a quarter turn. */
  sideways: boolean;
  /** Degrees by which the picture must be turned clockwise to make its lines straight. */
  angle: number;
}

const MIN_CONTRAST = 45;
const EDGE = 0.25;
const MARGIN = 0.01;

/** Splits the grey values into two groups (Otsu); `null` when the picture has only one. */
function split({ data }: Grey): number | null {
  const counts = new Float64Array(256);
  for (const v of data) counts[v]!++;
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * counts[v]!;
  let best = { score: 0, at: 0, gap: 0 };
  let below = 0;
  let sumBelow = 0;
  for (let v = 0; v < 255; v++) {
    below += counts[v]!;
    sumBelow += v * counts[v]!;
    const above = data.length - below;
    if (below === 0 || above === 0) continue;
    const gap = (sum - sumBelow) / above - sumBelow / below;
    const score = below * above * gap * gap;
    if (score > best.score) best = { score, at: v, gap };
  }
  return best.gap >= MIN_CONTRAST ? best.at : null;
}

/** The first and the last place where enough of the line is bright. */
function range(shares: Float64Array): [number, number] {
  const least = EDGE * shares.reduce((a, b) => Math.max(a, b), 0);
  return [shares.findIndex((s) => s >= least), shares.findLastIndex((s) => s >= least)];
}

/** The bright paper on a darker table. The whole picture when there is no such paper. */
export function pageBox(grey: Grey): Box {
  const { data, width, height } = grey;
  const all = { x: 0, y: 0, width, height };
  const limit = split(grey);
  if (limit === null) return all;
  const rows = new Float64Array(height);
  const columns = new Float64Array(width);
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++)
      if (data[i]! > limit) {
        rows[y]! += 1 / width;
        columns[x]! += 1 / height;
      }
  const [top, bottom] = range(rows);
  const [left, right] = range(columns);
  const pad = Math.round(MARGIN * Math.max(width, height));
  const x = Math.max(0, left - pad);
  const y = Math.max(0, top - pad);
  const box = {
    x,
    y,
    width: Math.min(width, right + pad + 1) - x,
    height: Math.min(height, bottom + pad + 1) - y,
  };
  // A small bright spot is a lamp or a window, and not a page.
  return box.width * box.height >= 0.08 * width * height ? box : all;
}

/** Mean of the square around each pixel. `radius` in pixels. */
export function localMean({ data, width, height }: Grey, radius: number): Uint8Array {
  const wide = width + 1;
  const sums = new Float64Array(wide * (height + 1));
  for (let y = 0, i = 0; y < height; y++) {
    let line = 0;
    for (let x = 0; x < width; x++, i++) {
      line += data[i]!;
      sums[(y + 1) * wide + x + 1] = sums[y * wide + x + 1]! + line;
    }
  }
  const mean = new Uint8Array(data.length);
  for (let y = 0, i = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius) * wide;
    const y1 = Math.min(height, y + radius + 1) * wide;
    for (let x = 0; x < width; x++, i++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      const total = sums[y1 + x1]! - sums[y0 + x1]! - sums[y1 + x0]! + sums[y0 + x0]!;
      mean[i] = total / (((y1 - y0) / wide) * (x1 - x0));
    }
  }
  return mean;
}

const INK = 0.86;
/** Parts of the longest side of the page. A letter is smaller; a ruled line or a photo is larger. */
const LETTER_LONG = 0.12;
const LETTER_SHORT = 0.035;
const MAX_POINTS = 60_000;

/** The places of ink that belongs to letters, as x and y one after the other. */
function letters(grey: Grey, box: Box): Float32Array {
  const { data, width } = grey;
  const longest = Math.max(box.width, box.height);
  const mean = localMean(grey, Math.max(4, Math.round(longest / 50)));
  const open = new Uint8Array(data.length);
  for (let y = box.y; y < box.y + box.height; y++)
    for (let i = y * width + box.x, end = i + box.width; i < end; i++)
      open[i] = data[i]! < INK * mean[i]! ? 1 : 0;

  const points: number[] = [];
  const stack: number[] = [];
  for (let y = box.y; y < box.y + box.height; y++)
    for (let x = box.x; x < box.x + box.width; x++) {
      const start = y * width + x;
      if (!open[start]) continue;
      open[start] = 0;
      stack.push(start);
      const from = points.length;
      // The first pixel of a letter that is met is in its top row.
      const y0 = y;
      let [x0, x1, y1] = [x, x, y];
      while (stack.length > 0) {
        const at = stack.pop()!;
        const px = at % width;
        const py = (at - px) / width;
        points.push(px, py);
        x0 = Math.min(x0, px);
        x1 = Math.max(x1, px);
        y1 = Math.max(y1, py);
        for (const next of [at - 1, at + 1, at - width, at + width])
          // Outside the box nothing is open, and a step over the edge ends in the margin.
          if (open[next]) {
            open[next] = 0;
            stack.push(next);
          }
      }
      const [short, long] = [x1 - x0, y1 - y0].sort((a, b) => a - b) as [number, number];
      const isLetter =
        points.length - from >= 6 && long <= LETTER_LONG * longest && short <= LETTER_SHORT * longest;
      if (!isLetter) points.length = from;
    }
  const step = Math.max(1, Math.ceil(points.length / 2 / MAX_POINTS));
  const some = new Float32Array(2 * Math.floor(points.length / 2 / step));
  for (let i = 0; i < some.length; i += 2) {
    some[i] = points[i * step]!;
    some[i + 1] = points[i * step + 1]!;
  }
  return some;
}

const MAX_ANGLE = 16;
const FEWEST_POINTS = 400;

/** How sharply the ink falls into lines, when the picture is turned by this angle. */
function sharpness(points: Float32Array, degrees: number, sideways: boolean, bins: Float64Array) {
  const sin = Math.sin((degrees * Math.PI) / 180);
  const cos = Math.cos((degrees * Math.PI) / 180);
  bins.fill(0);
  const middle = bins.length / 2;
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i]!;
    const y = points[i + 1]!;
    bins[Math.round((sideways ? x * cos - y * sin : x * sin + y * cos) + middle)]!++;
  }
  let score = 0;
  for (let i = 1; i < bins.length; i++) score += (bins[i]! - bins[i - 1]!) ** 2;
  return score;
}

export function pageShape(grey: Grey): PageShape {
  const box = pageBox(grey);
  const points = letters(grey, box);
  const straight = { box, sideways: false, angle: 0 };
  if (points.length < 2 * FEWEST_POINTS) return straight;
  const bins = new Float64Array(4 * (grey.width + grey.height));
  let best = { score: 0, angle: 0, sideways: false };
  const look = (angle: number, sideways: boolean) => {
    const score = sharpness(points, angle, sideways, bins);
    if (score > best.score) best = { score, angle, sideways };
  };
  for (const sideways of [false, true])
    for (let angle = -MAX_ANGLE; angle <= MAX_ANGLE; angle++) look(angle, sideways);
  const { angle, sideways } = best;
  for (let d = -0.75; d <= 0.75; d += 0.25) look(angle + d, sideways);
  return { box, sideways: best.sideways, angle: best.angle };
}
