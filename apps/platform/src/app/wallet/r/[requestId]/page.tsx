"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { VerifierBadge } from "@/components/VerifierBadge";
import { WalletShell } from "@/components/WalletShell";
import {
  Banner,
  Button,
  Card,
  Countdown,
  LinkButton,
  Pill,
  Toggle,
} from "@/components/ui";
import { CheckCircleIcon, CheckIcon, ShieldCheckIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { buildMockVerifierRequest } from "@/lib/mocks";
import { isPolicyMatchForCredential } from "@/lib/policies";
import { buildShareSummary, formatDisclosedValue } from "@/lib/share-summary";
import { useWalletStore } from "@/lib/store";
import { CLAIM_LABELS, formatShortDate, isCredentialExpired } from "@/lib/types";
import type { ClaimKey, Outcome } from "@/lib/types";

type ConsentResult = {
  outcome: Outcome;
  sharedLabels: string[];
  message?: string;
  canRetry?: boolean;
};

function WalletConsentInner() {
  const params = useParams<{ requestId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const mockScenario = searchParams.get("mock");

  const credentials = useWalletStore((s) => s.credentials);
  const unlocked = useWalletStore((s) => s.unlocked);
  const addOpenRequest = useWalletStore((s) => s.addOpenRequest);
  const removeOpenRequest = useWalletStore((s) => s.removeOpenRequest);
  const addReceipt = useWalletStore((s) => s.addReceipt);

  const requestId = decodeURIComponent(params.requestId);
  const request = useMemo(
    () => buildMockVerifierRequest(requestId, mockScenario),
    [requestId, mockScenario],
  );

  // Track unfinished request inside Inbox ("Requests you opened")
  useEffect(() => {
    if (!unlocked || request.state !== "PENDING") return;
    void addOpenRequest({
      requestId: request.requestId,
      verifierName: request.verifierName,
      verifierDomain: request.verifierDomain,
      purposeLabel: request.purposeLabel,
      policyId: request.policyId,
      openedAt: new Date().toISOString(),
      expiresAt: request.expiresAt,
    });
  }, [unlocked, request, addOpenRequest]);

  const matchingCredentials = useMemo(() => {
    if (mockScenario === "POLICY_MISMATCH") return [];
    return credentials.filter(
      (cred) =>
        !isCredentialExpired(cred.expiresAt) &&
        isPolicyMatchForCredential(
          request.acceptsTypes,
          request.requiredClaims,
          cred.type,
          cred.claims,
        ),
    );
  }, [credentials, request, mockScenario]);

  const [selectedCredId, setSelectedCredId] = useState<string>("");
  const [selectedOptional, setSelectedOptional] = useState<ClaimKey[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ConsentResult | null>(null);

  useEffect(() => {
    const first = matchingCredentials[0];
    if (first && (!selectedCredId || !matchingCredentials.some((c) => c.id === selectedCredId))) {
      setSelectedCredId(first.id);
    }
  }, [matchingCredentials, selectedCredId]);

  const chosenCredential =
    matchingCredentials.find((c) => c.id === selectedCredId) ?? matchingCredentials[0];

  const shareSummary = buildShareSummary(request.requiredClaims, selectedOptional);

  const neverSharedLabels = useMemo(() => {
    const shared = new Set<string>([...request.requiredClaims, ...selectedOptional]);
    const list: string[] = [];
    if (chosenCredential) {
      for (const k of Object.keys(chosenCredential.claims)) {
        if (!shared.has(k)) list.push(CLAIM_LABELS[k as ClaimKey] ?? k);
      }
    }
    for (const k of request.forbiddenClaims) {
      const label = CLAIM_LABELS[k];
      if (!shared.has(k) && !list.includes(label)) list.push(label);
    }
    return list;
  }, [chosenCredential, request.requiredClaims, request.forbiddenClaims, selectedOptional]);

  function toggleOptional(key: ClaimKey, checked: boolean) {
    setSelectedOptional((prev) =>
      checked ? (prev.includes(key) ? prev : [...prev, key]) : prev.filter((k) => k !== key),
    );
  }

  async function handleApprove() {
    if (submitting || !request.verifierVerified || !chosenCredential) return;
    setSubmitting(true);

    const sharedKeys = [...request.requiredClaims, ...selectedOptional];
    const sharedLabels = sharedKeys.map((k) => CLAIM_LABELS[k] ?? k);

    let outcome: Outcome = "VERIFIED";
    let message: string | undefined;
    let canRetry = false;

    if (mockScenario === "REJECTED_REVOKED") {
      outcome = "REJECTED";
      message = "This credential was revoked by the issuer on Base Sepolia.";
    } else if (mockScenario === "INCOMPLETE") {
      outcome = "INCOMPLETE";
      message = "A required claim could not be confirmed.";
    } else if (mockScenario === "UNABLE_RETRY") {
      outcome = "UNABLE_TO_VERIFY";
      message = "The blockchain could not be reached. Nothing was changed. Try again.";
      canRetry = true;
    } else if (mockScenario === "UNABLE_NO_RETRY") {
      outcome = "UNABLE_TO_VERIFY";
      message = "Verification service could not complete this request right now.";
      canRetry = false;
    } else if (mockScenario === "AGE_FALSE") {
      outcome = "VERIFIED";
      message = "Your proof was verified (under 18 reported). The verifier decides access.";
    }

    await removeOpenRequest(request.requestId);
    await addReceipt({
      id: `rcpt-${Date.now()}`,
      verifierName: request.verifierName,
      verifierDomain: request.verifierDomain,
      purposeLabel: request.purposeLabel,
      sharedClaims: outcome === "UNABLE_TO_VERIFY" ? [] : sharedLabels,
      outcome,
      timestamp: new Date().toISOString(),
      credentialTitle: chosenCredential.title,
    });

    setResult({ outcome, sharedLabels, message, canRetry });
    setSubmitting(false);
  }

  async function handleDecline() {
    await removeOpenRequest(request.requestId);
    await addReceipt({
      id: `rcpt-${Date.now()}`,
      verifierName: request.verifierName,
      verifierDomain: request.verifierDomain,
      purposeLabel: request.purposeLabel,
      sharedClaims: [],
      outcome: "DECLINED",
      timestamp: new Date().toISOString(),
    });
    setResult({ outcome: "DECLINED", sharedLabels: [] });
  }

  const blockedByState =
    request.state === "EXPIRED" ||
    request.state === "ALREADY_USED" ||
    request.state === "BUSY";

  return (
    <WalletShell
      focused
      backHref="/wallet"
      titlePill={`Request · ${request.verifierName}`}
      maxWidth="lg"
    >
      {result ? (
        /* Post-submit Result Screen (matching ./pngs/C-wallet/page-17.png) */
        <Card surface="solid" padded="xl" className="shadow-[0_12px_36px_rgb(26_26_26/0.08)]">
          <div className="flex flex-col items-start gap-4">
            <span
              className={cn(
                "inline-flex h-12 w-12 items-center justify-center rounded-full border",
                result.outcome === "VERIFIED"
                  ? "border-ok/30 bg-ok/10 text-ok"
                  : result.outcome === "INCOMPLETE"
                    ? "border-warn/30 bg-warn/10 text-warn"
                    : result.outcome === "DECLINED"
                      ? "border-ink/20 bg-ink/8 text-ink"
                      : "border-bad/30 bg-bad/10 text-bad",
              )}
            >
              <CheckCircleIcon size={24} />
            </span>

            <Pill
              tone={
                result.outcome === "VERIFIED"
                  ? "ok"
                  : result.outcome === "INCOMPLETE"
                    ? "warn"
                    : result.outcome === "DECLINED"
                      ? "neutral"
                      : "bad"
              }
            >
              {result.outcome.replaceAll("_", " ")}
            </Pill>

            <div>
              <h1 className="font-display text-[30px] font-bold leading-[34px] text-ink">
                {result.outcome === "VERIFIED"
                  ? "Shared"
                  : result.outcome === "DECLINED"
                    ? "Declined"
                    : result.outcome === "INCOMPLETE"
                      ? "Incomplete"
                      : result.outcome === "UNABLE_TO_VERIFY"
                        ? "Unable to verify"
                        : "Rejected"}
              </h1>
              <p
                className={cn(
                  "mt-1 text-[16px] font-semibold",
                  result.outcome === "VERIFIED"
                    ? "text-ok"
                    : result.outcome === "DECLINED"
                      ? "text-muted"
                      : result.outcome === "INCOMPLETE"
                        ? "text-warn"
                        : "text-bad",
                )}
              >
                {result.outcome === "VERIFIED"
                  ? `Sent to ${request.verifierName}`
                  : result.outcome === "DECLINED"
                    ? "Nothing was shared."
                    : result.message ?? "Check failed."}
              </p>
            </div>

            {result.outcome === "VERIFIED" && result.sharedLabels.length > 0 && (
              <div className="w-full border-t border-line/10 pt-4">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  You shared:
                </p>
                <ul className="mt-2 divide-y divide-line/10">
                  {result.sharedLabels.map((label) => (
                    <li
                      key={label}
                      className="flex items-center justify-between gap-3 py-2 text-[14.5px] text-ink"
                    >
                      <span className="inline-flex items-center gap-2">
                        <CheckIcon size={15} className="text-ok" />
                        <span>{label}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.outcome === "VERIFIED" && mockScenario === "AGE_FALSE" && (
              <Banner tone="warn" className="w-full">
                You proved your age status accurately as under 18. The verifier receives{" "}
                <strong className="font-semibold">outcome: VERIFIED</strong> with{" "}
                <span className="font-mono">ageOver18: false</span>.
              </Banner>
            )}

            <p className="text-[13px] leading-[19px] text-muted">
              A record is saved in Activity only on this device. ProofPass servers do not keep a list of what you shared.
            </p>

            <div className="flex flex-wrap gap-2">
              {result.canRetry && (
                <Button variant="primary" onClick={() => setResult(null)}>
                  Try again
                </Button>
              )}
              <Button variant="obsidian" onClick={() => router.replace("/wallet")}>
                Done
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        /* Solid white ConsentScreen matching ./pngs/C-wallet/page-15.png */
        <Card surface="solid" padded="xl" className="flex flex-col gap-5 shadow-[0_12px_36px_rgb(26_26_26/0.08)]">
          <h1 className="font-display text-[26px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
            Verification request
          </h1>

          <VerifierBadge
            name={request.verifierName}
            domain={request.verifierDomain}
            verified={request.verifierVerified}
          />

          {blockedByState && (
            <Banner tone="warn" title={request.state.replaceAll("_", " ")}>
              {request.state === "EXPIRED"
                ? "This request has expired. Ask the verifier for a fresh QR code."
                : request.state === "ALREADY_USED"
                  ? "This one-time request was already used."
                  : "This request is currently being processed. Please wait a moment."}
            </Banner>
          )}

          <div>
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
              Purpose
            </p>
            <p className="mt-1 font-display text-[21px] font-semibold leading-[26px] text-ink">
              {request.purposeLabel}
            </p>
          </div>

          {/* Live obsidian share summary */}
          <div className="flex items-center gap-2.5 rounded-[10px] bg-ink px-4 py-3 text-[13.5px] font-medium text-white">
            <ShieldCheckIcon size={17} className="text-white" />
            <span>{shareSummary}</span>
          </div>

          {matchingCredentials.length === 0 ? (
            <Banner tone="bad" title="No matching credential">
              {mockScenario === "POLICY_MISMATCH"
                ? "Your stored credentials do not satisfy this policy."
                : "You don't have an active credential that can answer this request."}
            </Banner>
          ) : (
            <>
              {/* "Prove it with" multi-credential radio chooser */}
              <fieldset className="flex flex-col gap-2">
                <legend className="text-[13px] font-semibold text-ink">
                  {matchingCredentials.length > 1 ? "Prove it with" : "Using credential"}
                </legend>
                <div className="mt-1 flex flex-col gap-2">
                  {matchingCredentials.map((cred) => {
                    const checked = chosenCredential?.id === cred.id;
                    return (
                      <label
                        key={cred.id}
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-[10px] border p-3.5 transition-colors",
                          checked
                            ? "border-accent bg-accent/5"
                            : "border-line/14 bg-card hover:border-line/35",
                        )}
                      >
                        <input
                          type="radio"
                          name="credential-choice"
                          checked={checked}
                          onChange={() => setSelectedCredId(cred.id)}
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <p className="text-[14.5px] font-semibold text-ink">
                            {cred.title} · {cred.issuerName}
                          </p>
                          <p className="mt-0.5 font-mono text-[12px] text-muted">
                            {cred.issuerOrigin} · added {formatShortDate(cred.addedAt)}
                          </p>
                          {request.policyId === "age-over-18" && (
                            <p className="mt-1 text-[12.5px] text-ink/80">
                              Will report:{" "}
                              <span className="font-mono font-semibold">
                                {mockScenario === "AGE_FALSE"
                                  ? "No (under 18)"
                                  : formatDisclosedValue("ageOver18", cred.claims.ageOver18)}
                              </span>
                            </p>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Required claims (locked on) */}
              <div className="border-t border-line/10 pt-3">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Required
                </p>
                <div className="divide-y divide-line/10">
                  {request.requiredClaims.map((key) => (
                    <Toggle
                      key={key}
                      label={CLAIM_LABELS[key] ?? key}
                      checked={true}
                      required
                      onChange={() => {}}
                    />
                  ))}
                </div>
              </div>

              {/* Optional claims (default off) */}
              {request.optionalClaims.length > 0 && (
                <div className="border-t border-line/10 pt-3">
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Optional
                  </p>
                  <div className="divide-y divide-line/10">
                    {request.optionalClaims.map((key) => (
                      <Toggle
                        key={key}
                        label={CLAIM_LABELS[key] ?? key}
                        checked={selectedOptional.includes(key)}
                        onChange={(checked) => toggleOptional(key, checked)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Always shared */}
          <div className="border-t border-line/10 pt-3">
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
              Always shared
            </p>
            <p className="mt-1 text-[13px] leading-[19px] text-ink/80">
              Issuer, credential type, validity dates, a technical key, and a status reference.
            </p>
          </div>

          {/* Never shared */}
          {neverSharedLabels.length > 0 && (
            <div className="border-t border-line/10 pt-3">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Never shared
              </p>
              <ul className="mt-2 divide-y divide-line/10">
                {neverSharedLabels.map((label) => (
                  <li
                    key={label}
                    className="flex items-center justify-between py-2 text-[13.5px] text-muted"
                  >
                    <span className="line-through">{label}</span>
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.07em]">
                      Hidden
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-[10px] border border-line/10 bg-bg px-4 py-3">
            <Countdown expiresAt={request.expiresAt} />
          </div>

          <div className="rounded-[10px] border border-dashed border-ink/25 bg-bg/50 px-4 py-3 text-[13px] font-medium text-ink">
            Once shared, information cannot be taken back.
          </div>

          <div className="flex flex-col gap-2">
            {request.verifierVerified && !blockedByState && matchingCredentials.length > 0 && (
              <Button
                variant="primary"
                size="lg"
                fullWidth
                loading={submitting}
                disabled={submitting}
                onClick={() => void handleApprove()}
              >
                Approve and share
              </Button>
            )}
            <Button variant="secondary" size="lg" fullWidth onClick={() => void handleDecline()}>
              Decline
            </Button>
            {(blockedByState || !request.verifierVerified || matchingCredentials.length === 0) && (
              <LinkButton href="/wallet" variant="ghost" fullWidth>
                Back to wallet
              </LinkButton>
            )}
          </div>
        </Card>
      )}
    </WalletShell>
  );
}

export default function WalletConsentPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <WalletConsentInner />
    </Suspense>
  );
}
