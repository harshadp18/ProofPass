/**
 * Draws the pages of a PDF in this browser. The file and its password stay in memory: pdf.js, its
 * worker and its image decoders are files of this app, and nothing is sent anywhere.
 */
import {
  getDocument,
  PasswordException,
  PasswordResponses,
  PDFWorker,
  VerbosityLevel,
} from "pdfjs-dist/legacy/build/pdf.mjs";
import { startWorker } from "./start-worker";

const MAX_PAGES = 5;
/** 72 points per inch: 324 dpi. The scan starts with a smaller copy. */
const SCALE = 4.5;
const MAX_SIDE = 4000;
const CLEANUP_MS = 1_000;

export class PdfPasswordError extends Error {
  constructor(readonly wrong: boolean) {
    super("password");
  }
}

const DECODERS: Record<string, string> = {
  "openjpeg.wasm": new URL("pdfjs-dist/wasm/openjpeg.wasm", import.meta.url).href,
  "jbig2.wasm": new URL("pdfjs-dist/wasm/jbig2.wasm", import.meta.url).href,
  "qcms_bg.wasm": new URL("pdfjs-dist/wasm/qcms_bg.wasm", import.meta.url).href,
};
/** Gives pdf.js its image decoders. Fonts and character maps are not needed to find a QR code. */
class DecoderFiles {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const url = DECODERS[filename];
    if (!url) throw new Error("not needed");
    const res = await fetch(url);
    if (!res.ok) throw new Error("not loaded");
    return new Uint8Array(await res.arrayBuffer());
  }
}

/** Calls `visit` with one page after the other until it returns something. */
export async function visitPages<T>(
  data: ArrayBuffer,
  password: string | undefined,
  visit: (page: HTMLCanvasElement) => Promise<T | null>,
): Promise<T | null> {
  const port = await startWorker(
    () => new Worker(new URL("./pdf.worker.ts", import.meta.url), { type: "module" }),
  );
  const worker = PDFWorker.create({ port, verbosity: VerbosityLevel.ERRORS });
  const task = getDocument({
    data,
    password,
    worker,
    disableFontFace: true,
    useWorkerFetch: false,
    BinaryDataFactory: DecoderFiles,
    wasmUrl: "/",
    verbosity: VerbosityLevel.ERRORS,
  });
  try {
    const document_ = await task.promise.catch((e: unknown) => {
      throw e instanceof PasswordException
        ? new PdfPasswordError(e.code === PasswordResponses.INCORRECT_PASSWORD)
        : e;
    });
    for (let n = 1; n <= Math.min(document_.numPages, MAX_PAGES); n++) {
      const page = await document_.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const scale = Math.min(SCALE, MAX_SIDE / Math.max(width, height));
      const viewport = page.getViewport({ scale });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const found = await visit(canvas);
      canvas.width = 0;
      if (found !== null) return found;
    }
    return null;
  } finally {
    // The worker is stopped in any case, so its answer is not waited for without end.
    await Promise.race([
      task.destroy().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, CLEANUP_MS)),
    ]);
    worker.destroy();
    port.terminate();
  }
}
