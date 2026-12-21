"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { WalletShell } from "@/components/WalletShell";
import { Banner, Button, Card, Field, SegmentedControl } from "@/components/ui";
import { parseProofPassLink } from "@/lib/links";

type ScanMode = "camera" | "upload" | "paste";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function WalletScanInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mockScenario = searchParams.get("mock");
  const initialModeParam = searchParams.get("mode");

  const [mode, setMode] = useState<ScanMode>("upload");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [pasteValue, setPasteValue] = useState("");
  const [foreignLink, setForeignLink] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerRef = useRef<{ stop: () => void; destroy: () => void } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Phone opens on Camera; md+ opens on Upload + Paste side-by-side without starting camera
  useEffect(() => {
    if (initialModeParam === "paste" || initialModeParam === "upload" || initialModeParam === "camera") {
      setMode(initialModeParam);
      if (initialModeParam === "camera") setCameraActive(true);
      return;
    }
    if (window.matchMedia("(max-width: 767px)").matches) {
      setMode("camera");
      setCameraActive(true);
    } else {
      setMode("upload");
    }
  }, [initialModeParam]);

  useEffect(() => {
    if (mockScenario === "NO_QR_IN_IMAGE") {
      setUploadError(
        "We couldn't find a QR code in that photo. Try a flatter, brighter photo or use the camera.",
      );
    }
  }, [mockScenario]);

  const handleDecodedValue = useCallback(
    (raw: string) => {
      setForeignLink(null);
      setUploadError(null);
      const parsed = parseProofPassLink(raw, typeof window !== "undefined" ? window.location.origin : undefined);
      if (parsed.kind === "foreign") {
        setForeignLink(raw);
        return;
      }
      router.push(parsed.path);
    },
    [router],
  );

  // Start / stop live camera strictly when user requests it
  useEffect(() => {
    if (mode !== "camera" || !cameraActive) {
      if (scannerRef.current) {
        scannerRef.current.stop();
        scannerRef.current.destroy();
        scannerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    setCameraError(null);

    async function startCamera() {
      const video = videoRef.current;
      if (!video) return;
      try {
        const { default: QrScanner } = await import("qr-scanner");
        if (cancelled) return;
        const scanner = new QrScanner(
          video,
          (result) => {
            scanner.stop();
            handleDecodedValue(result.data);
          },
          { returnDetailedScanResult: true, highlightScanRegion: true },
        );
        scannerRef.current = scanner;
        await scanner.start();
      } catch {
        if (!cancelled) {
          setCameraError("Camera blocked. Upload a photo or paste the link instead.");
          setCameraActive(false);
          setMode("upload");
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (scannerRef.current) {
        scannerRef.current.stop();
        scannerRef.current.destroy();
        scannerRef.current = null;
      }
    };
  }, [mode, cameraActive, handleDecodedValue]);

  useEffect(() => {
    return () => {
      if (thumbnailUrl) URL.revokeObjectURL(thumbnailUrl);
    };
  }, [thumbnailUrl]);

  async function handleImageFile(file: File | null | undefined) {
    if (!file) return;
    setForeignLink(null);
    setUploadError(null);
    setUploadStatus(null);

    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError("This photo is too large. Use a photo under 10 MB.");
      return;
    }

    const nextThumb = URL.createObjectURL(file);
    if (thumbnailUrl) URL.revokeObjectURL(thumbnailUrl);
    setThumbnailUrl(nextThumb);
    setUploadStatus("Reading the QR code…");

    try {
      const { default: QrScanner } = await import("qr-scanner");
      const result = await QrScanner.scanImage(file, { returnDetailedScanResult: true });
      setUploadStatus(null);
      handleDecodedValue(result.data);
    } catch {
      setUploadStatus(null);
      setUploadError(
        "We couldn't find a QR code in that photo. Try a flatter, brighter photo or use the camera.",
      );
    }
  }

  function handlePasteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pasteValue.trim()) return;
    handleDecodedValue(pasteValue);
  }

  return (
    <WalletShell maxWidth="4xl">
      <div className="flex flex-col gap-5">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            Wallet · Scan
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
            Scan or upload
          </h1>
        </div>

        <SegmentedControl
          ariaLabel="Scanner input mode"
          value={mode}
          onChange={(next) => {
            setMode(next);
            if (next === "camera") setCameraActive(true);
            else setCameraActive(false);
          }}
          options={[
            { value: "camera", label: "Camera" },
            { value: "upload", label: "Upload photo" },
            { value: "paste", label: "Paste link" },
          ]}
          className="max-w-md"
        />

        {foreignLink && (
          <Banner tone="bad" title="Unrecognized QR code">
            This QR code is not a ProofPass link. Do not enter any information.
          </Banner>
        )}

        {cameraError && <Banner tone="warn">{cameraError}</Banner>}

        {/* Main white card — on md+ in upload/paste modes shows Upload photo + Paste link side-by-side */}
        {mode === "camera" ? (
          <Card surface="solid" padded="lg" className="max-w-lg">
            <div className="relative overflow-hidden rounded-[12px] border border-line/12 bg-ink aspect-[4/3] flex items-center justify-center">
              <video
                ref={videoRef}
                muted
                playsInline
                className="h-full w-full object-cover"
              />
              {!cameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-bg p-6 text-center">
                  <p className="text-[14px] text-muted">
                    The camera starts only when you ask.
                  </p>
                  <Button variant="primary" onClick={() => setCameraActive(true)}>
                    Use camera
                  </Button>
                </div>
              )}
            </div>
            <p className="mt-3 text-[13px] text-muted">
              Point at a ProofPass verification QR, offer QR, or printed certificate QR.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Upload photo panel (decoded strictly client-side) */}
            <Card surface="solid" padded="xl" className="flex flex-col gap-4">
              <div>
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Decoded on this device
                </p>
                <h2 className="mt-1 font-display text-[19px] font-semibold text-ink">
                  Upload photo of QR code
                </h2>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  void handleImageFile(e.dataTransfer.files?.[0]);
                }}
                className={`flex flex-col items-center justify-center gap-3 rounded-[12px] border border-dashed p-6 text-center transition-colors ${
                  dragActive
                    ? "border-accent bg-accent/6"
                    : "border-ink/25 bg-bg/70"
                }`}
              >
                {thumbnailUrl && (
                  <img
                    src={thumbnailUrl}
                    alt="Uploaded QR preview"
                    className="h-24 w-24 rounded-[8px] border border-line/12 object-cover"
                  />
                )}
                {uploadStatus ? (
                  <div className="flex items-center gap-2 text-[14px] font-medium text-ink">
                    <span className="h-2 w-2 rounded-full bg-accent pulse-dot" />
                    <span>{uploadStatus}</span>
                  </div>
                ) : (
                  <p className="text-[13.5px] text-muted">
                    Drag and drop a photo here, or choose a file (up to 10 MB). Photos are never uploaded.
                  </p>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleImageFile(e.target.files?.[0])}
                  className="sr-only"
                />
                <Button
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose photo
                </Button>
              </div>

              {uploadError && <Banner tone="warn">{uploadError}</Banner>}

              <div className="pt-1">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setMode("camera");
                    setCameraActive(true);
                  }}
                >
                  Use camera instead
                </Button>
              </div>
            </Card>

            {/* Paste link panel (matching ./pngs/C-wallet/page-12.png) */}
            <Card surface="solid" padded="xl" className="flex flex-col gap-4">
              <div>
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Recommended on a laptop
                </p>
                <h2 className="mt-1 font-display text-[19px] font-semibold text-ink">
                  Paste the link shared with you
                </h2>
              </div>

              <form onSubmit={handlePasteSubmit} className="flex flex-col gap-3">
                <Field
                  label="Paste the link"
                  value={pasteValue}
                  onChange={(e) => setPasteValue(e.target.value)}
                  placeholder="https://proofpass-platform.example/wallet/r/..."
                  rightSlot={
                    <Button type="submit" variant="obsidian">
                      Open
                    </Button>
                  }
                />
                <p className="text-[13px] leading-[18px] text-muted">
                  Only ProofPass request, offer, and certificate links open. Anything else is refused.
                </p>
              </form>

              <div className="mt-auto border-t border-line/10 pt-4">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Quick demo links
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    onClick={() =>
                      handleDecodedValue("/wallet/r/req-cinema-age-18?mock=MULTI_MATCH")
                    }
                  >
                    Demo 18+ request
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      handleDecodedValue("/wallet/offer#o=offer-dce-2026-01&c=demo")
                    }
                  >
                    Demo offer
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => handleDecodedValue("https://evil-phishing.example/login")}
                  >
                    Test foreign QR
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>
    </WalletShell>
  );
}

export default function WalletScanPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <WalletScanInner />
    </Suspense>
  );
}
