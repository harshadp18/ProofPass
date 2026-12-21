"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ResultPanel } from "@/components/ResultPanel";
import { VerifierNav } from "@/components/VerifierNav";
import {
  Button,
  Card,
  Countdown,
  LinkButton,
  Pill,
  QrCode,
  Toast,
} from "@/components/ui";
import { buildMockVerificationResult, buildMockVerifierRequest } from "@/lib/mocks";
import { CLAIM_LABELS } from "@/lib/types";
import type { PolicyId } from "@/lib/types";

type Stage = "PENDING" | "VERIFYING" | "COMPLETED" | "CANCELLED";

function VerifierRequestDetailInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const mockScenario = searchParams.get("mock");
  const policyParam = searchParams.get("policy") as PolicyId | null;

  const requestId = decodeURIComponent(params.id);
  const request = useMemo(
    () => buildMockVerifierRequest(requestId, mockScenario, policyParam ?? undefined),
    [requestId, mockScenario, policyParam],
  );

  const initialStage: Stage =
    mockScenario === "REJECTED_REVOKED" ||
    mockScenario === "INCOMPLETE" ||
    mockScenario === "EXPIRED_CREDENTIAL" ||
    mockScenario === "UNABLE_RETRY"
      ? "COMPLETED"
      : mockScenario === "VERIFYING"
        ? "VERIFYING"
        : "PENDING";

  const [stage, setStage] = useState<Stage>(initialStage);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [origin, setOrigin] = useState("http://localhost:3000");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const walletUrl = `${origin}/wallet/r/${encodeURIComponent(requestId)}`;

  const result = useMemo(
    () => buildMockVerificationResult(request, mockScenario),
    [request, mockScenario],
  );

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(walletUrl);
      setToastMsg("Request link copied");
    } catch {
      setToastMsg("Copy unavailable");
    }
  }

  function simulateProgress() {
    setStage("VERIFYING");
    window.setTimeout(() => {
      setStage("COMPLETED");
    }, 900);
  }

  return (
    <VerifierNav>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Verify / Request
            </p>
            <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
              Verification request
            </h1>
          </div>
          <LinkButton href="/verify" variant="secondary">
            New request
          </LinkButton>
        </div>

        {stage === "COMPLETED" ? (
          <ResultPanel result={result} />
        ) : stage === "CANCELLED" ? (
          <Card surface="solid" padded="xl">
            <Pill tone="neutral">Cancelled</Pill>
            <h2 className="mt-3 font-display text-[26px] font-bold text-ink">
              Request cancelled
            </h2>
            <p className="mt-1 text-[14.5px] text-muted">
              This request can no longer be answered. Create a new request if needed.
            </p>
            <div className="mt-5">
              <LinkButton href="/verify" variant="primary">
                Create new request
              </LinkButton>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[auto_1fr] md:items-start">
            {/* Solid white QR column (calm, never animated) */}
            <Card surface="solid" padded="lg" className="flex flex-col items-center gap-4">
              <QrCode value={walletUrl} size={260} label={`Open verification request ${requestId}`} />
              <p className="max-w-[260px] break-all text-center font-mono text-[11.5px] leading-[17px] text-muted">
                {walletUrl}
              </p>
              <div className="flex w-full gap-2">
                <Button variant="secondary" fullWidth onClick={() => void handleCopy()}>
                  Copy link
                </Button>
                <LinkButton href={`/wallet/r/${encodeURIComponent(requestId)}`} variant="obsidian" fullWidth>
                  Open wallet
                </LinkButton>
              </div>
            </Card>

            {/* Live polling status panel */}
            <Card surface="solid" padded="xl" className="flex flex-col gap-5">
              <div className="flex items-center gap-2.5">
                <Pill tone="accent" dot>
                  {stage === "VERIFYING" ? "Verifying" : "Pending"}
                </Pill>
              </div>

              <div>
                <h2 className="font-display text-[30px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
                  {stage === "VERIFYING"
                    ? "Checking the proof…"
                    : "Waiting for a response…"}
                </h2>
                <p className="mt-1.5 text-[14.5px] leading-[21px] text-muted">
                  Ask the holder to scan the QR with their ProofPass wallet, or send them the link. This page updates by itself.
                </p>
              </div>

              <div className="rounded-[10px] border border-line/10 bg-bg px-4 py-3">
                <Countdown expiresAt={request.expiresAt} />
              </div>

              <dl className="divide-y divide-line/10 text-[14px]">
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-muted">Purpose</dt>
                  <dd className="font-semibold text-ink">{request.purposeLabel}</dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-muted">Will ask for</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {request.requiredClaims.map((c) => (
                      <Pill key={c} tone="accent" size="sm">
                        {CLAIM_LABELS[c]} (required)
                      </Pill>
                    ))}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-muted">Request ID</dt>
                  <dd className="font-mono text-[13px] text-ink">{request.requestId}</dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-2 border-t border-line/10 pt-4">
                <Button variant="primary" onClick={simulateProgress} loading={stage === "VERIFYING"}>
                  Simulate holder proof
                </Button>
                <Button variant="secondary" onClick={() => setStage("CANCELLED")}>
                  Cancel request
                </Button>
              </div>
            </Card>
          </div>
        )}
      </div>

      <Toast message={toastMsg} onDismiss={() => setToastMsg(null)} />
    </VerifierNav>
  );
}

export default function VerifierRequestDetailPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <VerifierRequestDetailInner />
    </Suspense>
  );
}
