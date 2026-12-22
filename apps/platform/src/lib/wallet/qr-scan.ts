/** Finds the Aadhaar QR code in a whole document. Runs only in this browser (SPEC §9.26, DV-51). */
import { qrKind, scanPlan } from "./qr-plan";
import type { QrAnswer, QrJob } from "./qr-reader.worker";
import { startWorker } from "./start-worker";

export interface QrReader {
  read(image: ImageData): Promise<string[]>;
  close(): void;
}

export async function openQrReader(): Promise<QrReader> {
  const worker = await startWorker(
    () => new Worker(new URL("./qr-reader.worker.ts", import.meta.url), { type: "module" }),
  );
  let last = 0;
  return {
    read: (image) =>
      new Promise((resolve, reject) => {
        const id = ++last;
        const failed = () => reject(new Error("The QR reader could not start"));
        const answer = ({ data }: MessageEvent<QrAnswer>) => {
          if (data.id !== id) return;
          worker.removeEventListener("message", answer);
          worker.removeEventListener("error", failed);
          if ("failed" in data) failed();
          else resolve(data.texts);
        };
        worker.addEventListener("message", answer);
        worker.addEventListener("error", failed, { once: true });
        worker.postMessage({ id, image } satisfies QrJob, [image.data.buffer]);
      }),
    close: () => worker.terminate(),
  };
}

/** What was found besides a Secure QR code; it explains a refusal. */
export interface Seen {
  legacy: boolean;
  other: string | null;
}

/** The digits of the first Secure QR code, or null. Stops as soon as one is read. */
export async function findSecureQr(
  source: HTMLCanvasElement | ImageBitmap,
  reader: QrReader,
  seen: Seen,
): Promise<string | null> {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("no canvas");
  try {
    for (const { x, y, width, height, target } of scanPlan(source.width, source.height)) {
      const scale = target / Math.max(width, height);
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      // A transparent picture has a white background.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height);
      const texts = await reader.read(context.getImageData(0, 0, canvas.width, canvas.height));
      for (const raw of texts) {
        const text = raw.trim();
        const kind = qrKind(text);
        if (kind === "SECURE") return text;
        if (kind === "LEGACY_XML") seen.legacy = true;
        else seen.other ??= text;
      }
    }
    return null;
  } finally {
    canvas.width = 0;
  }
}
