/** Decodes pictures away from the page, so the page stays usable. Nothing is fetched but the decoder. */
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";

const wasm = new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href;
prepareZXingModule({ overrides: { locateFile: () => wasm } });

export interface QrJob {
  id: number;
  image: ImageData;
}
export type QrAnswer = { id: number; texts: string[] } | { id: number; failed: true };

self.addEventListener("message", ({ data }: MessageEvent<QrJob>) => {
  readBarcodes(data.image, {
    formats: ["QRCode"],
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    tryDownscale: true,
    maxNumberOfSymbols: 8,
  })
    .then((found): QrAnswer => ({ id: data.id, texts: found.filter((r) => r.isValid).map((r) => r.text) }))
    .catch((): QrAnswer => ({ id: data.id, failed: true }))
    .then((answer) => self.postMessage(answer));
});
// For `startWorker`: the listener is there.
self.postMessage("ready");
