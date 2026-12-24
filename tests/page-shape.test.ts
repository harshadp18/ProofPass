import assert from "node:assert/strict";
import { test } from "node:test";
import { localMean, pageBox, pageShape, type Grey } from "../apps/platform/src/lib/wallet/page-shape.ts";

interface Photo {
  width?: number;
  height?: number;
  /** Size of the paper as a part of the picture. */
  paper?: number;
  /** Clockwise turn of the paper. */
  turned?: number;
  table?: number;
  ruled?: boolean;
  text?: boolean;
}
/** A paper with lines of small letters on a table, as grey values. */
function photo({ width = 700, height = 900, paper = 0.8, turned = 0, table = 70, ruled = false, text = true }: Photo): Grey {
  const data = new Uint8Array(width * height);
  const angle = (turned * Math.PI) / 180;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const isUpright = Math.abs(cos) > 0.7;
  const [pw, ph] = [(isUpright ? width : height) * paper, (isUpright ? height : width) * paper];
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) {
      const dx = x - width / 2;
      const dy = y - height / 2;
      // Back to the paper before it was turned.
      const px = dx * cos + dy * sin + pw / 2;
      const py = -dx * sin + dy * cos + ph / 2;
      if (px < 0 || py < 0 || px >= pw || py >= ph) {
        data[i] = table;
        continue;
      }
      const line = Math.floor(py / 18);
      // Letters of printed lines do not stand under each other.
      const along = px + ((line * 5) % 7);
      const letter = Math.floor(along / 7);
      const isInside = px > 40 && px < pw - 40 && py > 40 && py < ph - 40;
      const isInk = text && isInside && py % 18 < 8 && along % 7 < 5 && (letter * 7 + line * 5) % 6 !== 0;
      const isRule = ruled && isInside && (px % 120 < 2 || py % 90 < 2);
      data[i] = isInk || isRule ? 40 : 225;
    }
  return { data, width, height };
}

test("the angle of the lines is found, on any table", () => {
  for (const turned of [0, 1, 2, -3, 5, -10])
    for (const more of [{}, { table: 225 }, { ruled: true }]) {
      const shape = pageShape(photo({ turned, ...more }));
      assert.equal(shape.sideways, false, `${turned} ${JSON.stringify(more)}`);
      assert.ok(Math.abs(shape.angle + turned) <= 0.5, `${turned}: ${shape.angle}`);
    }
});

test("a page on its side is found", () => {
  for (const turned of [90, 92, 270, 267]) {
    const shape = pageShape(photo({ turned }));
    assert.equal(shape.sideways, true, String(turned));
    const rest = ((turned + 45) % 90) - 45;
    assert.ok(Math.abs(shape.angle + rest) <= 0.5, `${turned}: ${shape.angle}`);
  }
});

test("a small page is cut out, and a picture without a table stays whole", () => {
  const box = pageBox(photo({ paper: 0.5 }));
  for (const [value, wanted] of [
    [box.x, 175],
    [box.y, 225],
    [box.width, 350],
    [box.height, 450],
  ] as const)
    assert.ok(Math.abs(value - wanted) <= 25, `${value} ${wanted}`);
  const whole = { x: 0, y: 0, width: 700, height: 900 };
  assert.deepEqual(pageBox(photo({ table: 225 })), whole);
  assert.deepEqual(pageBox(photo({ paper: 0.1, text: false })), whole);
});

test("a picture without lines is left as it is", () => {
  for (const grey of [photo({ text: false, table: 225 }), { data: new Uint8Array(100), width: 10, height: 10 }]) {
    const { sideways, angle } = pageShape(grey);
    assert.deepEqual([sideways, angle], [false, 0]);
  }
});

test("the mean around a pixel ends at the edges", () => {
  const grey = { data: Uint8Array.from([0, 90, 0, 90, 0, 90, 0, 90, 0]), width: 3, height: 3 };
  assert.deepEqual([...localMean(grey, 1)], [45, 45, 45, 45, 40, 45, 45, 45, 45]);
  assert.deepEqual([...localMean(grey, 9)], Array(9).fill(40));
});
