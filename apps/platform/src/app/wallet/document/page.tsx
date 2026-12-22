"use client";

import type { IssuerResolveResponse } from "@proofpass/core/api/platform";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { DocumentAssurance } from "@/components/DocumentAssurance";
import { DocumentConsent } from "@/components/DocumentConsent";
import { QrCamera } from "@/components/QrCamera";
import { VerdictCard } from "@/components/VerdictCard";
import { WalletShell } from "@/components/WalletShell";
import { Banner, Button, Card, LinkButton, Pill, SegmentedControl } from "@/components/ui";
import { messageOf } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatDisclosedValue } from "@/lib/share-summary";
import {
  AADHAAR_FIXTURES,
  BRIDGE_ORIGIN,
  checkAadhaarQr,
  checkMarksheet,
  DocumentError,
  hasDemoFixtures,
  MARKSHEET_FIXTURES,
  QR_IMAGE_TYPES,
  readPdf,
  readQrImage,
  type CheckedDocument,
  type DocumentKind,
} from "@/lib/wallet/documents";
import { InvalidCredentialError, resolveIssuer } from "@/lib/wallet/offers";
import { useWalletStore } from "@/lib/wallet/store";
import { claimLabel, hostOf } from "@/lib/wallet/view";

type Mode = "upload" | "fixture" | "camera";

/** What the holder chose; only in memory, and sent only after the consent. */
type Chosen = { kind: "AADHAAR"; qr: string } | { kind: "MARKSHEET"; pdf: Blob };

const errorText = (e: unknown) =>
  e instanceof DocumentError || e instanceof InvalidCredentialError ? e.message : messageOf(e);

const eyebrow = "font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted";

export default function WalletDocumentPage() {
  const router = useRouter();
  const status = useWalletStore((s) => s.status);
  const init = useWalletStore((s) => s.init);
  const addCredential = useWalletStore((s) => s.addCredential);
  const showToast = useWalletStore((s) => s.showToast);

  const [bridge, setBridge] = useState<IssuerResolveResponse | null>(null);
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [isPhone, setIsPhone] = useState(false);
  const [kind, setKind] = useState<DocumentKind>("AADHAAR");
  const [mode, setMode] = useState<Mode>("upload");
  const [reading, setReading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<CheckedDocument | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void init();
    if (window.matchMedia("(max-width: 767px)").matches) {
      setIsPhone(true);
      setMode("camera");
    }
  }, [init]);

  const loadBridge = useCallback(async () => {
    setBridgeError(null);
    try {
      const found = BRIDGE_ORIGIN && (await resolveIssuer(BRIDGE_ORIGIN));
      if (found) setBridge(found);
      else setBridgeError("The document check is not registered with ProofPass yet.");
    } catch (e) {
      setBridgeError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    if (status === "NO_VAULT") router.replace("/wallet/setup?next=/wallet/document");
    else if (status === "LOCKED") router.replace("/wallet/unlock?next=/wallet/document");
    else if (status === "UNLOCKED") void loadBridge();
  }, [status, loadBridge, router]);

  const isMarksheet = kind === "MARKSHEET";

  function startOver() {
    setChosen(null);
    setChecked(null);
    setAgreed(false);
    setError(null);
  }

  async function read(source: () => Promise<Blob>) {
    setError(null);
    setReading(true);
    try {
      const file = await source();
      setChosen(
        isMarksheet
          ? { kind: "MARKSHEET", pdf: await readPdf(file) }
          : { kind: "AADHAAR", qr: await readQrImage(file) },
      );
    } catch (e) {
      setError(errorText(e));
    }
    setReading(false);
  }
  const readFile = (file: File | null | undefined) => file && void read(async () => file);
  const readFixture = (name: string) =>
    void read(async () => {
      const res = await fetch(`/demo/${name}`);
      if (!res.ok) throw new DocumentError("The test document could not be loaded. Try again.");
      return res.blob();
    });

  async function handleCheck() {
    if (!chosen || !bridge || !agreed || checking) return;
    setError(null);
    setChecking(true);
    try {
      setChecked(
        chosen.kind === "MARKSHEET"
          ? await checkMarksheet(chosen.pdf, bridge)
          : await checkAadhaarQr(chosen.qr, bridge),
      );
      setChosen(null);
    } catch (e) {
      setError(errorText(e));
    }
    setChecking(false);
  }

  async function handleAdd() {
    if (!checked?.minted || adding) return;
    setError(null);
    setAdding(true);
    try {
      await addCredential(checked.credential);
      showToast("Credential added");
      router.replace("/wallet");
    } catch (e) {
      setError(errorText(e));
      setAdding(false);
    }
  }

  if (status !== "UNAVAILABLE" && (status !== "UNLOCKED" || (!bridge && !bridgeError))) {
    return (
      <div className="relative min-h-dvh flex items-center justify-center p-6">
        <Backdrop variant="ambient" position="fixed" />
        <Card surface="glass" padded="lg" className="text-center">
          <span className="text-[14px] font-medium text-ink">Opening document check…</span>
        </Card>
      </div>
    );
  }

  const options = [
    { value: "upload" as const, label: "Upload" },
    ...(hasDemoFixtures
      ? [
          {
            value: "fixture" as const,
            label: (
              <>
                <span className="sm:hidden">{isMarksheet ? "Test file" : "Test QR"}</span>
                <span className="hidden sm:inline">Use a test document</span>
              </>
            ),
          },
        ]
      : []),
    ...(isMarksheet ? [] : [{ value: "camera" as const, label: "Camera" }]),
  ];

  return (
    <WalletShell focused backHref="/wallet" titlePill="Add a document" maxWidth="lg">
      <Card surface="solid" padded="xl" className="shadow-[0_12px_36px_rgb(26_26_26/0.08)]">
        <p className={eyebrow}>{isMarksheet ? "Marksheet" : "Aadhaar QR"}</p>
        <h1 className="mt-1 font-display text-[28px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
          Add a document
        </h1>

        {bridge && (
          <div className="mt-5 flex flex-wrap items-start justify-between gap-3 border-b border-line/10 pb-4">
            <div>
              <p className="text-[15px] font-semibold text-ink">{bridge.name}</p>
              <p className="mt-0.5 font-mono text-[12.5px] text-muted">{hostOf(bridge.origin)}</p>
            </div>
            <Pill tone="ok" size="sm">
              Verified issuer
            </Pill>
          </div>
        )}

        {bridgeError && (
          <Banner
            tone="warn"
            title="Not available"
            className="mt-4"
            action={
              BRIDGE_ORIGIN && (
                <Button variant="secondary" onClick={() => void loadBridge()}>
                  Try again
                </Button>
              )
            }
          >
            {bridgeError}
          </Banner>
        )}
        {error && (
          <Banner tone="warn" className="mt-4">
            {error}
          </Banner>
        )}

        {bridge && !chosen && !checked && (
          <div className="mt-5 flex flex-col gap-4">
            <SegmentedControl
              ariaLabel="Type of document"
              value={kind}
              onChange={(next) => {
                setKind(next);
                setMode(next === "AADHAAR" && isPhone ? "camera" : "upload");
                setError(null);
              }}
              options={[
                { value: "AADHAAR", label: "Aadhaar QR" },
                { value: "MARKSHEET", label: "Marksheet" },
              ]}
            />
            <SegmentedControl
              ariaLabel="How to add the document"
              value={mode}
              onChange={(next) => {
                setMode(next);
                setError(null);
              }}
              options={
                isPhone && !isMarksheet ? [...options.slice(-1), ...options.slice(0, -1)] : options
              }
            />

            {mode === "upload" && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  readFile(e.dataTransfer.files?.[0]);
                }}
                className={cn(
                  "flex flex-col items-center justify-center gap-3 rounded-[12px] border border-dashed p-6 text-center transition-colors",
                  dragActive ? "border-accent bg-accent/6" : "border-ink/25 bg-bg/70",
                )}
              >
                <p className="text-[13.5px] text-muted">
                  {isMarksheet
                    ? "Drag and drop the signed PDF here, or choose a file (up to 4.4 MB). Use the original file exactly as you downloaded it."
                    : "Drag and drop a picture of the QR code here, or choose a file (up to 5 MB). The picture is read on this device and never uploaded."}
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  aria-label={isMarksheet ? "Signed PDF" : "Picture of the QR code"}
                  accept={isMarksheet ? "application/pdf" : QR_IMAGE_TYPES.join(",")}
                  onChange={(e) => {
                    readFile(e.target.files?.[0]);
                    // The same file can be chosen again.
                    e.target.value = "";
                  }}
                  className="sr-only"
                />
                <Button
                  variant="secondary"
                  loading={reading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {isMarksheet
                    ? reading
                      ? "Reading the file…"
                      : "Choose PDF"
                    : reading
                      ? "Reading the QR code…"
                      : "Choose picture"}
                </Button>
              </div>
            )}

            {mode === "fixture" && (
              <div>
                <p className="text-[13.5px] leading-[19px] text-muted">
                  {isMarksheet
                    ? "Invented marksheets, signed with a ProofPass test certificate. None of these is from a real board."
                    : "Invented people, signed with a ProofPass test key. None of these is an Aadhaar."}
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(isMarksheet ? MARKSHEET_FIXTURES : AADHAAR_FIXTURES).map(({ file, label }) => (
                    <Button
                      key={file}
                      variant="secondary"
                      fullWidth
                      disabled={reading}
                      onClick={() => readFixture(file)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {mode === "camera" && (
              <>
                <QrCamera
                  onRead={(qr) => setChosen({ kind: "AADHAAR", qr })}
                  onBlocked={() => {
                    setMode("upload");
                    setError("Camera blocked. Upload a picture of the QR code instead.");
                  }}
                />
                <p className="text-[13px] text-muted">
                  Hold the QR code flat and close, so that it fills the frame.
                </p>
              </>
            )}
          </div>
        )}

        {bridge && chosen && (
          <div className="mt-5 flex flex-col gap-4">
            <h2 className="font-display text-[22px] font-semibold leading-[28px] text-ink">
              {isMarksheet ? "File ready. Check it?" : "QR code read. Check it?"}
            </h2>
            <DocumentConsent kind={kind} agreed={agreed} disabled={checking} onChange={setAgreed} />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                loading={checking}
                disabled={!agreed}
                onClick={() => void handleCheck()}
              >
                Check document
              </Button>
              <Button variant="secondary" disabled={checking} onClick={startOver}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {checked && (
          <div className="mt-5 flex flex-col gap-4">
            <VerdictCard result={checked.result} />
            {checked.minted ? (
              <>
                <div>
                  <p className={eyebrow}>It can prove:</p>
                  <dl className="mt-2 divide-y divide-line/10">
                    {Object.entries(checked.credential.claims).map(([key, value]) => (
                      <div key={key} className="flex items-center justify-between gap-3 py-2.5">
                        <dt className="text-[14.5px] text-ink">{claimLabel(key)}</dt>
                        <dd className="font-mono text-[13px] text-ink">
                          {formatDisclosedValue(key, value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <div className="rounded-[10px] border border-line/10 bg-bg px-4 py-3">
                  <DocumentAssurance />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" loading={adding} onClick={() => void handleAdd()}>
                    Add to my wallet
                  </Button>
                  <Button variant="secondary" disabled={adding} onClick={startOver}>
                    Discard
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={startOver}>
                  Try another document
                </Button>
                <LinkButton href="/wallet" variant="secondary">
                  Back to wallet
                </LinkButton>
              </div>
            )}
          </div>
        )}
      </Card>
    </WalletShell>
  );
}
