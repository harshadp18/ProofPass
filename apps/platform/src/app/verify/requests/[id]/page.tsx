"use client";

import { VerifierRequestResponse } from "@proofpass/core/api/platform";
import { VerificationCodeSchema, messageForCode, outcomeForCode } from "@proofpass/core/outcome";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PortalState } from "@/components/PortalState";
import { ResultPanel, type ResultView } from "@/components/ResultPanel";
import { VerifierNav } from "@/components/VerifierNav";
import {
  Banner,
  Button,
  Card,
  Countdown,
  LinkButton,
  Pill,
  QrCode,
  Toast,
} from "@/components/ui";
import { apiFetch, messageOf } from "@/lib/api-client";
import { useSession } from "@/lib/session";
import { formatDisclosedValue } from "@/lib/share-summary";
import { claimLabel } from "@/lib/wallet/view";

const POLL_MS = 1_500;
const SLOW_POLL_MS = 5_000;
const ASSURANCE = {
  ISSUED_BY_INSTITUTION: "Issued by the organisation from its own records",
  DOCUMENT_ATTESTED:
    "Document cryptographically authentic; holder biometric/OTP binding on roadmap",
};

function toResultView(
  request: VerifierRequestResponse,
  verifier: { name: string; domain: string },
): ResultView {
  const { outcome, outcomeCode, disclosedClaims } = request;
  const row = (required: boolean) => (key: string) => ({
    key,
    label: claimLabel(key),
    value: key in disclosedClaims ? formatDisclosedValue(key, disclosedClaims[key]) : "Not shared",
    required,
  });
  const shown = outcome === "VERIFIED" || outcome === "INCOMPLETE";
  return {
    outcome: outcomeCode === "CREDENTIAL_EXPIRED" ? "EXPIRED" : outcome!,
    message: outcomeCode ? messageForCode(outcomeCode) : undefined,
    assurance: shown && request.assurance ? ASSURANCE[request.assurance] : "",
    testEvidence: request.evidence === "TEST",
    verifierName: verifier.name,
    verifierDomain: verifier.domain,
    purposeLabel: request.purpose,
    issuerName: request.issuerName ?? "",
    disclosedClaims: shown
      ? [...request.requiredClaims.map(row(true)), ...request.optionalClaims.map(row(false))]
      : [],
    ageOver18:
      typeof disclosedClaims.ageOver18 === "boolean" ? disclosedClaims.ageOver18 : undefined,
    checks: request.checks.map((c, i) => ({
      index: String(i + 1).padStart(2, "0"),
      label: c.label,
      status: c.passed === null ? "NOT_REACHED" : c.passed ? "PASSED" : "FAILED",
    })),
  };
}

/** Note about an attempt that did not finish the request (SPEC §9.9 step 3). */
function LastAttempt({ code }: { code: string }) {
  const known = VerificationCodeSchema.safeParse(code);
  if (!known.success) return null;
  const message = messageForCode(known.data).replace(/\.$/, "");
  return outcomeForCode(known.data) === "UNABLE_TO_VERIFY" ? (
    <p className="rounded-[10px] border border-line/10 bg-bg px-4 py-3 text-[13.5px] text-muted">
      The last attempt could not be checked ({message}). Waiting for the holder to retry.
    </p>
  ) : (
    <Banner tone="bad">
      The last attempt was rejected ({message}). Waiting for another attempt.
    </Banner>
  );
}

export default function VerifierRequestDetailPage() {
  return (
    <VerifierNav>
      <RequestDetail />
    </VerifierNav>
  );
}

function RequestDetail() {
  const { id: requestId } = useParams<{ id: string }>();
  const { user } = useSession("VERIFIER");
  const client = useQueryClient();
  const url = `/api/v1/verifier/requests/${encodeURIComponent(requestId)}`;
  const queryKey = ["request", requestId];
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  const {
    data: request,
    error,
    failureCount,
  } = useQuery({
    queryKey,
    queryFn: () => apiFetch(url, { schema: VerifierRequestResponse }),
    staleTime: 0,
    refetchInterval: ({ state }) => {
      const current = state.data?.state;
      if (current && current !== "PENDING" && current !== "VERIFYING") return false;
      if (!current && state.error) return false;
      return hidden || state.fetchFailureCount > 0 || state.error ? SLOW_POLL_MS : POLL_MS;
    },
    refetchIntervalInBackground: true,
  });
  const refresh = useCallback(
    () => void client.invalidateQueries({ queryKey: ["request", requestId] }),
    [client, requestId],
  );
  const cancel = useMutation({
    mutationFn: () => apiFetch(`${url}/cancel`, { method: "POST" }),
    onSettled: refresh,
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  if (!request) return <PortalState error={error} />;

  const stage = request.state;
  const walletUrl = `${window.location.origin}/wallet/r/${requestId}`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(walletUrl);
      setToastMsg("Request link copied");
    } catch {
      setToastMsg("Copy unavailable");
    }
  }

  return (
    <>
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

        {(stage === "COMPLETED" || stage === "DECLINED") && user?.verifier ? (
          <ResultPanel result={toResultView(request, user.verifier)} />
        ) : stage === "CANCELLED" || stage === "EXPIRED" ? (
          <Card surface="solid" padded="xl">
            <Pill tone="neutral">{stage === "EXPIRED" ? "Expired" : "Cancelled"}</Pill>
            <h2 className="mt-3 font-display text-[26px] font-bold text-ink">
              {stage === "EXPIRED" ? "Request expired" : "Request cancelled"}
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

              {failureCount > 0 ? (
                <p className="text-[13.5px] text-muted">Reconnecting…</p>
              ) : (
                stage === "PENDING" &&
                request.lastErrorCode && <LastAttempt code={request.lastErrorCode} />
              )}
              {cancel.error && <Banner tone="bad">{messageOf(cancel.error)}</Banner>}

              <div className="rounded-[10px] border border-line/10 bg-bg px-4 py-3">
                <Countdown expiresAt={request.expiresAt} onExpire={refresh} />
              </div>

              <dl className="divide-y divide-line/10 text-[14px]">
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-muted">Purpose</dt>
                  <dd className="font-semibold text-ink">{request.purpose}</dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-muted">Will ask for</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {request.requiredClaims.map((c) => (
                      <Pill key={c} tone="accent" size="sm">
                        {claimLabel(c)} (required)
                      </Pill>
                    ))}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-muted">Request ID</dt>
                  <dd className="font-mono text-[13px] text-ink">{request.id}</dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-2 border-t border-line/10 pt-4">
                <Button
                  variant="secondary"
                  loading={cancel.isPending}
                  disabled={stage === "VERIFYING"}
                  onClick={() => cancel.mutate()}
                >
                  Cancel request
                </Button>
              </div>
            </Card>
          </div>
        )}
      </div>

      <Toast message={toastMsg} onDismiss={() => setToastMsg(null)} />
    </>
  );
}
