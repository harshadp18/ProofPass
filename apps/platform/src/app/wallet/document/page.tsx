"use client";

import type { IssuerResolveResponse } from "@proofpass/core/api/platform";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { DocumentAssurance } from "@/components/DocumentAssurance";
import { DocumentConsent } from "@/components/DocumentConsent";
import { QrCamera } from "@/components/QrCamera";
import { ScannedForm } from "@/components/ScannedForm";
import { VerdictCard } from "@/components/VerdictCard";
import { WalletShell } from "@/components/WalletShell";
import {
  Banner,
  Button,
  Card,
  ConfirmDialog,
  Field,
  LinkButton,
  Pill,
  SegmentedControl,
} from "@/components/ui";
import { messageOf } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatDisclosedValue } from "@/lib/share-summary";
import {
  AADHAAR_FIXTURES,
  BRIDGE_ORIGIN,
  canScanImages,
  checkDocument,
  DocumentError,
  hasDemoFixtures,
  MARKSHEET_FIXTURES,
  nameOn,
  OTHER_FIXTURES,
  PasswordNeeded,
  readAadhaarFile,
  readOriginalPdf,
  readSignedDocument,
  refuseLegacyQr,
  type CheckedDocument,
  type Chosen,
  type DocumentKind,
  type Scanned,
} from "@/lib/wallet/documents";
import { InvalidCredentialError, resolveIssuer } from "@/lib/wallet/offers";
import { differsFromWallet, matchesCard } from "@/lib/wallet/names";
import { useCredentials, useWalletStore } from "@/lib/wallet/store";
import type { ScannedCard } from "@/lib/wallet/vault";
import { claimLabel, hostOf } from "@/lib/wallet/view";
import type { ScannedField } from "@proofpass/attest/browser";
import { VCT, VCT_DISPLAY_NAMES } from "@proofpass/core/vct";

type Mode = "upload" | "fixture" | "camera";

/** Words and test files of a type. For a PDF the bridge finds out itself what the document is. */
const KINDS = {
  AADHAAR: {
    title: "Aadhaar",
    input: "Aadhaar document",
    fixtures: AADHAAR_FIXTURES,
    fixtureNote: "Invented people, signed with a ProofPass test key. None of these is an Aadhaar.",
  },
  MARKSHEET: {
    title: "Marksheet",
    input: "Signed PDF or picture",
    fixtures: MARKSHEET_FIXTURES,
    fixtureNote:
      "Invented marksheets, signed with a ProofPass test certificate. None of these is from a real board.",
  },
  OTHER: {
    title: "Degree or other DigiLocker document",
    input: "Signed PDF or picture",
    fixtures: OTHER_FIXTURES,
    fixtureNote:
      "Invented documents, signed by a ProofPass test locker. None of these is from DigiLocker.",
  },
} as const;

interface Problem {
  text: string;
  title?: string;
  code?: string;
  aadhaar?: boolean;
  note?: string;
}
const problemOf = (e: unknown): Problem =>
  e instanceof DocumentError
    ? { text: e.message, title: e.title, code: e.code, aadhaar: e.aadhaar, note: e.note }
    : { text: e instanceof InvalidCredentialError ? e.message : messageOf(e) };

const TAB_OF = {
  AADHAAR: "AADHAAR",
  MARKSHEET: "MARKSHEET",
  DEGREE: "OTHER",
  LICENCE: "OTHER",
  LISTED: "OTHER",
  UNKNOWN: null,
} as const;
/** One line when the document belongs in another tab; the check goes on with the right kind. */
function otherTab(chosen: Chosen, tab: DocumentKind): string | null {
  if (chosen.send === "SIGNED_QR") return null;
  const paper = chosen.send === "PDF" ? chosen.paper : { kind: "AADHAAR" as const, type: "Aadhaar" };
  const right = TAB_OF[paper.kind];
  return right && right !== tab
    ? `This looks like another kind of document: ${paper.type}. We continue with that.`
    : null;
}

/** The holder decides whose document it is, before anything is sent (DV-78). */
interface Question {
  name: string | null;
  differs: boolean;
}
function OtherName() {
  return (
    <Banner tone="warn" title="The name does not match">
      This is not the name on the checked documents in your wallet. Continue only if the document is
      yours, for example with a shorter form of your name. Its card will say &quot;Name not
      matched&quot;.
    </Banner>
  );
}

const eyebrow = "font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted";

export default function WalletDocumentPage() {
  const router = useRouter();
  const status = useWalletStore((s) => s.status);
  const init = useWalletStore((s) => s.init);
  const addCredential = useWalletStore((s) => s.addCredential);
  const addScan = useWalletStore((s) => s.addScan);
  const showToast = useWalletStore((s) => s.showToast);
  const credentials = useCredentials();

  const [bridge, setBridge] = useState<IssuerResolveResponse | null>(null);
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [isPhone, setIsPhone] = useState(false);
  const [kind, setKind] = useState<DocumentKind>("AADHAAR");
  const [mode, setMode] = useState<Mode>("upload");
  const [reading, setReading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  /** A PDF that needs its password. The file and the password stay in this tab's memory. */
  const [locked, setLocked] = useState<{ file: Blob; wrong: boolean } | null>(null);
  const [password, setPassword] = useState("");
  const [chosen, setChosen] = useState<Chosen | null>(null);
  /** Read from a picture. Of this nothing is sent, so there is nothing to agree to. */
  const [scanned, setScanned] = useState<Scanned | null>(null);
  /** The picture card for which the original PDF is checked, and whether the PDF belongs to it. */
  const [card, setCard] = useState<ScannedCard | null>(null);
  const [cardMatch, setCardMatch] = useState(false);
  const original = useWalletStore((s) => s.original);
  const setOriginal = useWalletStore((s) => s.setOriginal);
  const [agreed, setAgreed] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<CheckedDocument | null>(null);
  const [otherName, setOtherName] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<Problem | null>(null);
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

  const isAadhaar = kind === "AADHAAR";
  const words = KINDS[kind];

  function forgetLocked() {
    setLocked(null);
    setPassword("");
  }

  function startOver() {
    forgetLocked();
    setChosen(null);
    setScanned(null);
    setCard(null);
    setCardMatch(false);
    setQuestion(null);
    setChecked(null);
    setOtherName(false);
    setAgreed(false);
    setError(null);
  }

  function openAadhaar() {
    startOver();
    setKind("AADHAAR");
    setMode(isPhone ? "camera" : "upload");
  }

  async function read(source: () => Promise<Blob>, secret?: string, of = card, tab = kind) {
    if (reading) return;
    setError(null);
    setReading(true);
    let file: Blob | undefined;
    try {
      file = await source();
      const found = await (of
        ? readOriginalPdf(file, tab, secret)
        : tab === "AADHAAR"
          ? readAadhaarFile(file, secret)
          : readSignedDocument(file, tab, secret));
      if ("scanned" in found) setScanned(found);
      else setChosen(found);
      forgetLocked();
    } catch (e) {
      setPassword("");
      if (e instanceof PasswordNeeded && file) setLocked({ file, wrong: e.wrong });
      else {
        forgetLocked();
        setError(problemOf(e));
      }
    }
    setReading(false);
  }
  const readFile = (file: File | null | undefined) => file && void read(async () => file);
  const unlockPdf = () => locked && password && void read(async () => locked.file, password);

  // "Verify with the original PDF" on a picture card in the wallet.
  useEffect(() => {
    if (!bridge || !original) return;
    const tab = /marksheet/i.test(original.card.type) ? "MARKSHEET" : "OTHER";
    setOriginal(null);
    setCard(original.card);
    setKind(tab);
    setMode("upload");
    void read(async () => original.file, undefined, original.card, tab);
    // Once for each chosen file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, original]);

  // A copied screenshot or file can be pasted anywhere on the page.
  const pasting = useRef<(file: File) => void>(() => {});
  useEffect(() => {
    pasting.current = (file) => {
      if (bridge && !chosen && !scanned && !checked && mode === "upload") readFile(file);
    };
  });
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const file = e.clipboardData?.files[0];
      if (!file) return;
      e.preventDefault();
      pasting.current(file);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);

  function readCamera(text: string) {
    try {
      setChosen({ send: "AADHAAR_QR", qr: refuseLegacyQr(text) });
    } catch (e) {
      setMode("upload");
      setError(problemOf(e));
    }
  }
  const readFixture = (name: string) =>
    void read(async () => {
      const res = await fetch(`/demo/${name}`);
      if (!res.ok) throw new DocumentError("The test document could not be loaded. Try again.");
      return res.blob();
    });

  async function handleAsk() {
    if (!chosen || !agreed || checking) return;
    setError(null);
    const name = await nameOn(chosen).catch(() => null);
    setQuestion({ name, differs: differsFromWallet(name, credentials) });
  }

  function handleNotMine() {
    startOver();
    setError({
      title: "Nothing was issued",
      text: "The document was not sent. Add only documents that are yours.",
    });
  }

  async function handleCheck() {
    if (!chosen || !bridge || !question || checking) return;
    const { name } = question;
    setQuestion(null);
    setChecking(true);
    try {
      const { nameInClaims } = await import("@proofpass/attest/browser");
      const found = await checkDocument(chosen, bridge);
      if (found.minted) {
        const { claims, evidence } = found.credential;
        const holder = nameInClaims(claims) ?? name;
        setOtherName(differsFromWallet(holder, credentials, evidence === "TEST"));
        const type = chosen.send === "PDF" ? chosen.paper.type : "";
        setCardMatch(card !== null && matchesCard(card, { type, name: holder, claims }));
      }
      setChecked(found);
      setChosen(null);
    } catch (e) {
      setError(problemOf(e));
    }
    setChecking(false);
  }

  async function handleAdd() {
    if (!checked?.minted || adding) return;
    setError(null);
    setAdding(true);
    try {
      await addCredential(
        otherName ? { ...checked.credential, nameMatch: "NOT_MATCHED" } : checked.credential,
        cardMatch ? card?.id : undefined,
      );
      showToast(cardMatch ? "Verified. The picture card was removed" : "Credential added");
      router.replace("/wallet");
    } catch (e) {
      setError(problemOf(e));
      setAdding(false);
    }
  }

  async function handleScan(type: string, fields: ScannedField[]) {
    if (adding) return;
    setError(null);
    setAdding(true);
    try {
      await addScan({ type, fields });
      showToast("Unverified card saved");
      router.replace("/wallet");
    } catch (e) {
      setError(problemOf(e));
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
                <span className="sm:hidden">{isAadhaar ? "Test QR" : "Test file"}</span>
                <span className="hidden sm:inline">Use a test document</span>
              </>
            ),
          },
        ]
      : []),
    ...(isAadhaar ? [{ value: "camera" as const, label: "Camera" }] : []),
  ];

  return (
    <WalletShell focused backHref="/wallet" titlePill="Add a document" maxWidth="lg">
      <Card surface="solid" padded="xl" className="shadow-[0_12px_36px_rgb(26_26_26/0.08)]">
        <p className={eyebrow}>{words.title}</p>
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
          <Banner
            tone="warn"
            title={error.title}
            className="mt-4"
            action={
              error.aadhaar && (
                <Button variant="secondary" onClick={openAadhaar}>
                  Open the Aadhaar tab
                </Button>
              )
            }
          >
            {error.text}
            {error.note && <span className="mt-1.5 block">{error.note}</span>}
            {error.code && (
              <span className="mt-1.5 block font-mono text-[11px] text-muted">{error.code}</span>
            )}
          </Banner>
        )}

        {scanned && (
          <ScannedForm
            paper={scanned.scanned}
            hasCode={scanned.hasCode}
            saving={adding}
            onSave={(fields) => void handleScan(scanned.scanned.type, fields)}
            onDiscard={startOver}
          />
        )}

        {card && !checked && (
          <p className="mt-4 text-[14px] leading-[20px] text-muted">
            Original PDF for your picture card: {card.type}. The credential is made from the PDF only.
          </p>
        )}

        {bridge && !chosen && !scanned && !checked && (
          <div className="mt-5 flex flex-col gap-4">
            <SegmentedControl
              ariaLabel="Type of document"
              value={kind}
              onChange={(next) => {
                setKind(next);
                forgetLocked();
                setMode(next === "AADHAAR" && isPhone ? "camera" : "upload");
                setError(null);
              }}
              options={[
                { value: "AADHAAR", label: "Aadhaar" },
                { value: "MARKSHEET", label: "Marksheet" },
                {
                  value: "OTHER",
                  label: (
                    <>
                      Other<span className="hidden sm:inline"> document</span>
                    </>
                  ),
                },
              ]}
            />
            <SegmentedControl
              ariaLabel="How to add the document"
              value={mode}
              onChange={(next) => {
                setMode(next);
                forgetLocked();
                setError(null);
              }}
              options={
                isPhone && isAadhaar ? [...options.slice(-1), ...options.slice(0, -1)] : options
              }
            />

            {mode === "upload" && locked && (
              <div className="flex flex-col gap-3 rounded-[12px] border border-line/14 bg-bg/70 p-6">
                <Field
                  label="Password of the PDF"
                  type="password"
                  autoComplete="off"
                  autoFocus
                  value={password}
                  disabled={reading}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && unlockPdf()}
                  error={locked.wrong ? "That password does not open this PDF." : undefined}
                  helper="For an e-Aadhaar: the first four letters of your name in capitals and your year of birth."
                />
                <p className="text-[13px] leading-[19px] text-muted">
                  The PDF is opened on this device. The file and its password are never sent or stored.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" loading={reading} disabled={!password} onClick={unlockPdf}>
                    {reading ? "Reading the document…" : "Open PDF"}
                  </Button>
                  <Button variant="secondary" disabled={reading} onClick={forgetLocked}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {mode === "upload" && !locked && (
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
                  {isAadhaar
                    ? "Drag and drop, paste or choose the whole document: the PDF, a photo or a screenshot. No cropping needed. It is read on this device first; you see what would be sent before you agree."
                    : "Drag and drop, paste or choose the signed PDF from DigiLocker, exactly as you downloaded it. A photo or a scan can't be verified: a printed page has no digital signature." +
                      (canScanImages ? " We can only read it into an unverified card for you." : "")}
                </p>
                {/* No "accept": a phone greys out a forwarded PDF that has no type or a wrong one. */}
                <input
                  ref={fileInputRef}
                  type="file"
                  aria-label={words.input}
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
                  {reading ? "Reading the document…" : "Upload document"}
                </Button>
                {!isAadhaar && (
                  <p className="text-[13px] leading-[19px] text-muted">
                    PDF up to 4.4 MB. Pictures are scanned on this device and are never uploaded.
                  </p>
                )}
              </div>
            )}

            {mode === "fixture" && (
              <div>
                <p className="text-[13.5px] leading-[19px] text-muted">
                  {words.fixtureNote}
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {words.fixtures.map(({ file, label }) => (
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
                  onRead={readCamera}
                  onBlocked={() => {
                    setMode("upload");
                    setError({ text: "Camera blocked. Upload the document instead." });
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
              {chosen.send === "PDF" ? "File ready. Check it?" : "QR code read. Check it?"}
            </h2>
            {otherTab(chosen, kind) && (
              <p className="text-[14px] leading-[20px] text-muted">{otherTab(chosen, kind)}</p>
            )}
            <DocumentConsent
              chosen={chosen}
              agreed={agreed}
              disabled={checking}
              onChange={setAgreed}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                loading={checking}
                disabled={!agreed}
                onClick={() => void handleAsk()}
              >
                Check document
              </Button>
              <Button variant="secondary" disabled={checking} onClick={startOver}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        <ConfirmDialog
          open={question !== null}
          eyebrow="Before it is checked"
          title="Is this your document?"
          description={
            <>
              {question?.name ? (
                <>
                  Name on the document:{" "}
                  <strong className="font-semibold text-ink">{question.name}</strong>
                </>
              ) : (
                "We could not read a name on it here. Look at the document yourself."
              )}
              <span className="mt-2 block">
                A signature proves that a document is genuine, not whose it is. Add only your own.
              </span>
            </>
          }
          extraFields={question?.differs && <OtherName />}
          variant="primary"
          confirmLabel="Yes, it is mine"
          cancelLabel="No"
          onConfirm={() => void handleCheck()}
          onCancel={handleNotMine}
        />

        {checked && (
          <div className="mt-5 flex flex-col gap-4">
            <VerdictCard checked={checked} />
            {checked.minted ? (
              <>
                <div>
                  <p className="font-display text-[17px] font-semibold text-ink">
                    {VCT_DISPLAY_NAMES[checked.credential.vct]}
                  </p>
                  {checked.credential.vct === VCT.DIGILOCKER_DOCUMENT && (
                    <p className="mt-1 text-[13.5px] leading-[19px] text-muted">
                      The signature is genuine, but we don&apos;t read the content of this layout. The
                      credential proves only what the document is.
                    </p>
                  )}
                  <p className={cn(eyebrow, "mt-3")}>It can prove:</p>
                  <dl className="mt-2 divide-y divide-line/10">
                    {Object.entries(checked.credential.claims).map(([key, value]) => (
                      <div key={key} className="flex items-center justify-between gap-3 py-2.5">
                        <dt className="text-[14.5px] text-ink">{claimLabel(key)}</dt>
                        <dd className="font-mono text-[13px] text-ink [overflow-wrap:anywhere]">
                          {formatDisclosedValue(key, value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
                {card && (
                  <Banner tone={cardMatch ? "ok" : "warn"} animate={false}>
                    {cardMatch
                      ? "This PDF matches the picture. The picture card is removed when you add the credential."
                      : "This PDF does not match the picture. If you add it, both stay in your wallet."}
                  </Banner>
                )}
                {otherName && <OtherName />}
                <div className="rounded-[10px] border border-line/10 bg-bg px-4 py-3">
                  <DocumentAssurance nameMatch={otherName ? "NOT_MATCHED" : undefined} />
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
                {checked.result.reason === "AADHAAR_PDF" && (
                  <Button variant="secondary" onClick={openAadhaar}>
                    Open the Aadhaar tab
                  </Button>
                )}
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
