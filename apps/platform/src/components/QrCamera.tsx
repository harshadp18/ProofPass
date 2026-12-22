"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "./ui";

/** Camera panel in the style of `/wallet/scan`. It starts only after a click (D-33). */
export function QrCamera({
  onRead,
  onBlocked,
}: {
  onRead: (text: string) => void;
  onBlocked: () => void;
}) {
  const [active, setActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handlers = useRef({ onRead, onBlocked });
  useEffect(() => {
    handlers.current = { onRead, onBlocked };
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!active || !video) return;
    let scanner: { start: () => Promise<void>; stop: () => void; destroy: () => void } | null = null;
    let cancelled = false;
    void (async () => {
      try {
        const { default: QrScanner } = await import("qr-scanner");
        if (cancelled) return;
        scanner = new QrScanner(
          video,
          (result) => {
            scanner?.stop();
            handlers.current.onRead(result.data);
          },
          {
            returnDetailedScanResult: true,
            highlightScanRegion: true,
            // A Secure QR code is dense: the default of 400 px loses its modules.
            calculateScanRegion: ({ videoWidth, videoHeight }) => {
              const size = Math.round(Math.min(videoWidth, videoHeight) * 0.9);
              const scaled = Math.min(size, 1000);
              return {
                x: Math.round((videoWidth - size) / 2),
                y: Math.round((videoHeight - size) / 2),
                width: size,
                height: size,
                downScaledWidth: scaled,
                downScaledHeight: scaled,
              };
            },
          },
        );
        await scanner.start();
      } catch {
        if (!cancelled) handlers.current.onBlocked();
      }
    })();
    return () => {
      cancelled = true;
      scanner?.stop();
      scanner?.destroy();
    };
  }, [active]);

  return (
    <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[12px] border border-line/12 bg-ink">
      <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
      {!active && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-bg p-6 text-center">
          <p className="text-[14px] text-muted">The camera starts only when you ask.</p>
          <Button variant="primary" onClick={() => setActive(true)}>
            Use camera
          </Button>
        </div>
      )}
    </div>
  );
}
