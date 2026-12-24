"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Backdrop, BrandMark, Pill, TxLink } from "@/components/IssuerPrimitives";
import { useIssuer } from "@/lib/issuer-context";

type DocStatus = "VERIFIED" | "REVOKED" | "SUSPENDED" | "EXPIRED";

function PublicPaperCheckInner() {
  const params = useParams<{ docId: string }>();
  const searchParams = useSearchParams();
  const docId = decodeURIComponent(params.docId);
  const mockParam = searchParams.get("mock")?.toUpperCase();

  const status: DocStatus =
    mockParam === "REVOKED"
      ? "REVOKED"
      : mockParam === "SUSPENDED"
        ? "SUSPENDED"
        : mockParam === "EXPIRED"
          ? "EXPIRED"
          : "VERIFIED";

  const [code, setCode] = useState("");
  const [revealed, setRevealed] = useState(false);

  const issuerName = "Demo College of Engineering";
  const issuerOrigin = "demo-college.example";
  const { platformOrigin: platformUrl } = useIssuer();

  const headline =
    status === "VERIFIED"
      ? `VERIFIED DOCUMENT — Issued by ${issuerName}`
      : status === "REVOKED"
        ? "REVOKED"
        : status === "SUSPENDED"
          ? "SUSPENDED"
          : "EXPIRED";

  const toneClass =
    status === "VERIFIED"
      ? "bg-ok/8 border-ok/25 text-ok"
      : status === "REVOKED"
        ? "bg-bad/8 border-bad/25 text-bad"
        : "bg-warn/8 border-warn/25 text-warn";

  return (
    <div className="relative min-h-dvh flex flex-col text-ink">
      <Backdrop />

      <header className="relative z-20 mx-auto flex h-[76px] w-full max-w-[1440px] items-center justify-between px-5 md:px-10">
        <Link href="/login" className="inline-flex min-h-[44px] items-center gap-2 text-[13px] font-bold uppercase tracking-[0.12em] text-ink">
          <BrandMark size={19} />
          <span>ProofPass Verify Document</span>
        </Link>
        <span className="font-mono text-[11.5px] font-medium text-ink/80">{issuerOrigin}</span>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-16 pt-4">
        <div className="w-full max-w-lg overflow-hidden rounded-[16px] border border-line/12 bg-card shadow-[0_14px_40px_rgb(26_26_26/0.10)]">
          {/* Solid status verdict header */}
          <div className={`border-b p-6 ${toneClass}`}>
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] opacity-80">
              Public paper check · {docId}
            </p>
            <h1 className="mt-1.5 font-display text-[26px] font-extrabold leading-[30px] tracking-[-0.02em]">
              {headline}
            </h1>
            <p className="mt-2 text-[14px] text-ink">
              {status === "VERIFIED"
                ? "This printed certificate matches a valid record signed by the issuer and anchored on Base Sepolia."
                : status === "REVOKED"
                  ? "This document has been permanently revoked by the issuer."
                  : status === "SUSPENDED"
                    ? "This document is currently suspended by the issuer."
                    : "This document has passed its validity date."}
            </p>
          </div>

          <div className="p-6 flex flex-col gap-5">
            <dl className="divide-y divide-line/10 text-[14px]">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted">Issuer</dt>
                <dd className="font-semibold text-ink">{issuerName}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-muted">Document ID</dt>
                <dd className="font-mono text-[13px] text-ink">{docId}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted">Registry status</dt>
                <dd>
                  <Pill
                    tone={
                      status === "VERIFIED" ? "ok" : status === "REVOKED" ? "bad" : "warn"
                    }
                  >
                    {status}
                  </Pill>
                </dd>
              </div>
              {status !== "VERIFIED" && (
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-muted">Status anchor</dt>
                  <dd>
                    <TxLink txHash="0x3a9c0018df91b22014c0112233445566778899aabbccddeeff00112233447e44" />
                  </dd>
                </div>
              )}
            </dl>

            {/* Claim-code reveal for visual comparison */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (code.trim().length >= 4) setRevealed(true);
              }}
              className="rounded-[12px] border border-line/12 bg-bg p-4 flex flex-col gap-3"
            >
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
                Code printed on the paper
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="K7M2-9P4Q"
                    className="min-h-[44px] w-full min-w-0 flex-1 rounded-[8px] border border-line/20 bg-card px-3 font-mono text-[14px] tracking-[0.08em] uppercase text-ink"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] shrink-0 cursor-pointer rounded-[8px] bg-ink px-5 text-[13.5px] font-semibold text-white hover:bg-ink/88"
                  >
                    Reveal
                  </button>
                </div>
              </label>

              {revealed && (
                <dl className="divide-y divide-line/10 rounded-[8px] border border-line/10 bg-card px-3.5 text-[13.5px] enter-soft">
                  <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <dt className="text-muted shrink-0">Holder name</dt>
                    <dd className="font-semibold text-ink sm:text-right">Demo Student 003</dd>
                  </div>
                  <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <dt className="text-muted shrink-0">Credential</dt>
                    <dd className="text-ink sm:text-right">Degree — B.E. Computer Engineering</dd>
                  </div>
                  <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <dt className="text-muted shrink-0">Graduation year</dt>
                    <dd className="font-mono text-ink num sm:text-right">2026</dd>
                  </div>
                </dl>
              )}
            </form>

            <a
              href={`${platformUrl}/wallet/paper?iss=${encodeURIComponent(issuerOrigin)}&doc=${encodeURIComponent(docId)}`}
              className="flex min-h-[48px] w-full items-center justify-center rounded-[8px] bg-accent px-5 text-[15px] font-semibold text-white transition-all hover:brightness-95 active:scale-[0.98]"
            >
              Add to my ProofPass wallet
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function PublicPaperCheckPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <PublicPaperCheckInner />
    </Suspense>
  );
}
