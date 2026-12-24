/**
 * Text recognition on this device (DV-75). It only fills the form of an unverified card. The program,
 * its data and the picture stay on this origin, and nothing is sent.
 */
import type { ScannedWord } from "@proofpass/attest/browser";
import { drawPage, shapeOf } from "./page-picture";

const LIMIT_MS = 30_000;

export class OcrTimeout extends Error {}

export interface Reading {
  words: ScannedWord[];
  /** Words that were read without much doubt. */
  clear: number;
}
const SURE = 60;
const isWord = (text: string) => (text.match(/\p{L}/gu)?.length ?? 0) >= 3;
/** So many clear words, or such a part of all words, and the page is not upside down. */
const ENOUGH = 25;
const ENOUGH_SHARE = 0.5;

/**
 * The words of a photo with their places, on a page that is drawn straight. Ends after 30 seconds,
 * whatever the worker does.
 */
export async function readWords(picture: ImageBitmap): Promise<Reading> {
  let stop: (() => Promise<unknown>) | undefined;
  let over = false;
  let best: Reading | undefined;
  let timer: number | undefined;
  const limit = new Promise<Reading>((resolve, reject) => {
    timer = window.setTimeout(() => (best ? resolve(best) : reject(new OcrTimeout())), LIMIT_MS);
  });
  const work = async (): Promise<Reading> => {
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
    const shape = over ? null : shapeOf(picture);
    // Its lines show how a page is turned, but not which end is up. The clearer reading is used.
    for (const turns of shape?.sideways ? [1, 3] : [0, 2]) {
      if (over || !shape) break;
      const canvas = drawPage(picture, shape, turns);
      const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
      canvas.width = 0;
      const found = (data.blocks ?? []).flatMap((block) =>
        block.paragraphs.flatMap((paragraph) =>
          paragraph.lines.flatMap((line) =>
            line.words.map((word) => ({
              text: word.text,
              left: word.bbox.x0,
              right: word.bbox.x1,
              bottom: line.bbox.y1,
              size: line.bbox.y1 - line.bbox.y0,
              isClear: word.confidence >= SURE && isWord(word.text),
            })),
          ),
        ),
      );
      const clear = found.filter((word) => word.isClear).length;
      if (!best || clear > best.clear) best = { clear, words: found };
      const all = found.filter((word) => isWord(word.text)).length;
      if (clear >= ENOUGH || (clear >= 5 && clear >= ENOUGH_SHARE * all)) break;
    }
    return best ?? { words: [], clear: 0 };
  };
  const working = work();
  try {
    return await Promise.race([working, limit]);
  } finally {
    over = true;
    window.clearTimeout(timer);
    // A worker that is still starting stops as soon as it is there.
    if (stop) void stop();
    else void working.then(() => stop?.()).catch(() => {});
  }
}
