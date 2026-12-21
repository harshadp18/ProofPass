"use client";

import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export interface QrCodeProps {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}

/**
 * Always renders on a solid white quiet zone (EC level M, margin 2).
 * Never animated. Uses canvas rendering (no dangerouslySetInnerHTML).
 */
export function QrCode({ value, size = 240, label, className }: QrCodeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;
    let active = true;
    setFailed(false);

    QRCode.toCanvas(canvas, value, {
      width: size,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#1a1a1a",
        light: "#ffffff",
      },
    }).catch(() => {
      if (active) setFailed(true);
    });

    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div
      className={cn(
        "inline-flex items-center justify-center rounded-[12px] border border-line/12 bg-card p-3 shadow-[0_2px_10px_rgb(26_26_26/0.05)]",
        className,
      )}
    >
      {failed ? (
        <div
          style={{ width: size, height: size }}
          className="flex items-center justify-center rounded-[6px] bg-bg p-4 text-center text-[13px] text-muted"
        >
          QR code unavailable. Use the link instead.
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          role="img"
          aria-label={label ?? `QR code for ${value}`}
          className="block rounded-[4px]"
        />
      )}
    </div>
  );
}
