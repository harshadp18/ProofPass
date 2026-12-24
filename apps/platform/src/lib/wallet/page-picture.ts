/** Draws the page of a photo straight, cropped and with even light, for the text recognition (DV-79). */
import { localMean, pageShape, type Grey, type PageShape } from "./page-shape";

/** Enough to find the page and its lines. */
const LOOK_SIDE = 1000;
/** Smaller pages are doubled up to this size: thin letters are read much better then. */
const MAX_SIDE = 2200;
/** Paper becomes this bright, whatever shadow is on it. */
const PAPER = 235;

function newCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("no canvas");
  context.imageSmoothingQuality = "high";
  // A transparent picture has a white background.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

function greyOf({ data, width, height }: ImageData): Grey {
  const grey = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < grey.length; i++, p += 4)
    grey[i] = 0.299 * data[p]! + 0.587 * data[p + 1]! + 0.114 * data[p + 2]!;
  return { data: grey, width, height };
}

/** The box is in pixels of the picture. */
export function shapeOf(picture: ImageBitmap): PageShape {
  const scale = Math.min(1, LOOK_SIDE / Math.max(picture.width, picture.height));
  const { canvas, context } = newCanvas(picture.width * scale, picture.height * scale);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const shape = pageShape(greyOf(context.getImageData(0, 0, canvas.width, canvas.height)));
  canvas.width = 0;
  const { x, y, width, height } = shape.box;
  return {
    ...shape,
    box: { x: x / scale, y: y / scale, width: width / scale, height: height / scale },
  };
}

/** More than the page itself: its edges are not found exactly, and a photo has a perspective. */
const ROOM = 1.03;

/** Size of the straight page. A tilted page on a table fills only a part of its box. */
function pageSize(picture: ImageBitmap, { box, angle }: PageShape): [number, number] {
  const sin = Math.abs(Math.sin((angle * Math.PI) / 180));
  const cos = Math.cos((angle * Math.PI) / 180);
  const { width, height } = box;
  const isWhole = width > 0.98 * picture.width && height > 0.98 * picture.height;
  if (isWhole) return [width * cos + height * sin, width * sin + height * cos];
  const part = cos * cos - sin * sin;
  const inner = [(width * cos - height * sin) / part, (height * cos - width * sin) / part];
  return [inner[0]! * ROOM, inner[1]! * ROOM];
}

/** `turns`: quarter turns clockwise, after the lines are straight. */
export function drawPage(picture: ImageBitmap, shape: PageShape, turns: number): HTMLCanvasElement {
  const { x, y, width, height } = shape.box;
  const angle = ((shape.angle + 90 * turns) * Math.PI) / 180;
  const size = pageSize(picture, shape);
  const [wide, high] = turns % 2 ? [size[1], size[0]] : size;
  const longest = Math.max(wide, high);
  const scale = Math.min(longest * 2, MAX_SIDE) / longest;
  const { canvas, context } = newCanvas(wide * scale, high * scale);
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(angle);
  context.scale(scale, scale);
  context.drawImage(picture, x, y, width, height, -width / 2, -height / 2, width, height);
  context.resetTransform();

  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const grey = greyOf(image);
  const mean = localMean(grey, Math.round(Math.max(grey.width, grey.height) / 30));
  for (let i = 0, p = 0; i < grey.data.length; i++, p += 4) {
    const v = Math.min(255, (PAPER * grey.data[i]!) / Math.max(1, mean[i]!));
    image.data[p] = image.data[p + 1] = image.data[p + 2] = v;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
