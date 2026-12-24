/**
 * Text recognition on this device (DV-75). It only fills the form of an unverified card. The program,
 * its data and the picture stay on this origin, and nothing is sent.
 */
import type { ScannedWord } from "@proofpass/attest/browser";

/** Smaller pictures are doubled up to this size: thin letters are read much better then. */
const MAX_SIDE = 2000;
const LIMIT_MS = 30_000;

export class OcrTimeout extends Error {}

function drawn(picture: ImageBitmap): HTMLCanvasElement {
  const longest = Math.max(picture.width, picture.height);
  const scale = Math.min(longest * 2, MAX_SIDE) / longest;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The words of a picture with their places. Ends after 30 seconds, whatever the worker does. */
export async function readWords(picture: ImageBitmap): Promise<ScannedWord[]> {
  const canvas = drawn(picture);
  let stop: (() => Promise<unknown>) | undefined;
  let over = false;
  let timer: number | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new OcrTimeout()), LIMIT_MS);
  });
  const work = async () => {
    const { createWorker } = await import("tesseract.js");
    const at = (path: string) => `${window.location.origin}/ocr${path}`;
    const worker = await createWorker("eng", 1, {
      workerPath: at("/worker.min.js"),
      corePath: at("/core"),
      langPath: at("/lang"),
      // A blob worker would follow the policy of the page, which has no WebAssembly.
      workerBlobURL: false,
      cacheMethod: "none",
      errorHandler: () => {},
    });
    stop = () => worker.terminate();
    if (over) return [];
    const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
    return (data.blocks ?? []).flatMap((block) =>
      block.paragraphs.flatMap((paragraph) =>
        paragraph.lines.flatMap((line) =>
          line.words.map((word) => ({
            text: word.text,
            left: word.bbox.x0,
            right: word.bbox.x1,
            bottom: line.bbox.y1,
            size: line.bbox.y1 - line.bbox.y0,
          })),
        ),
      ),
    );
  };
  const working = work();
  try {
    return await Promise.race([working, limit]);
  } finally {
    over = true;
    window.clearTimeout(timer);
    canvas.width = 0;
    // A worker that is still starting stops as soon as it is there.
    if (stop) void stop();
    else void working.then(() => stop?.()).catch(() => {});
  }
}
