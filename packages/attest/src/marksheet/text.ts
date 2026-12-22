/** Text layer of a verified PDF (SPEC §5.14.4). No OCR: a scan has no text. */
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
// Registers the worker code in this thread, so pdf.js loads no file by name at run time.
import 'pdfjs-dist/legacy/build/pdf.worker.mjs';

export const MAX_PAGES = 10;
export const MAX_TEXT = 200_000;

/** Lines of all pages, or `null` when the file is too long or cannot be read. */
export async function extractText(pdf: Uint8Array): Promise<string | null> {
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
    let text = '';
    for (let n = 1; n <= document.numPages; n++) {
      const page = await document.getPage(n);
      const { items } = await page.getTextContent();
      for (const item of items) {
        if (!('str' in item)) continue;
        text += item.str + (item.hasEOL ? '\n' : '');
        if (text.length > MAX_TEXT) return null;
      }
      text += '\n';
    }
    return text;
  } catch {
    return null;
  } finally {
    await task.destroy();
  }
}
