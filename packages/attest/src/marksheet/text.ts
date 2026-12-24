/** Text layer of a verified PDF (SPEC §5.14.4). No OCR: a scan has no text. */
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
// Registers the worker code in this thread, so pdf.js loads no file by name at run time.
import 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { MAX_PAGES, pageCollector, type PageText } from './rows';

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
    const pages = pageCollector();
    for (let n = 1; n <= document.numPages; n++) {
      const { items } = await (await document.getPage(n)).getTextContent();
      if (!pages.add(items)) return null;
    }
    return pages.text;
  } catch {
    return null;
  } finally {
    await task.destroy();
  }
}

/** Text in the order of the file, for `scripts/`. */
export const extractText = async (pdf: Uint8Array): Promise<string | null> =>
  (await readPages(pdf))?.raw ?? null;
