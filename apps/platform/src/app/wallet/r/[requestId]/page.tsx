"use client";

import type { WalletRequestResponse } from "@proofpass/core/api/platform";
import { messageForCode } from "@proofpass/core/outcome";
import { VCT_DISPLAY_NAMES } from "@proofpass/core/vct";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DocumentAssurance } from "@/components/DocumentAssurance";
import { ExtensionBadge } from "@/components/ExtensionBadge";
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
import { ApiError, messageOf } from "@/lib/api-client";
import { formatDisclosedValue } from "@/lib/share-summary";
import { formatShortDate } from "@/lib/types";
import {
  declineRequest,
  fetchRequest,
  followsPolicy,
  matchCredentials,
  mayAnswer,
  sendProof,
} from "@/lib/wallet/present";
import { platformOrigin } from "@/lib/wallet/links";
import { checkReturnTo } from "@/lib/wallet/return-to";
import "@/lib/wallet/test-hooks";
import { useCredentials, useWalletStore } from "@/lib/wallet/store";
import { useIsSynced } from "@/lib/wallet/sync";
import type { Receipt, VaultCredential } from "@/lib/wallet/vault";
import { claimLabel, hostOf } from "@/lib/wallet/view";

const POLL_MS = 2_000;
/** The result stays on the screen this long before the wallet returns (§9.10 step 10). */
const RETURN_MS = 1_500;

type ConsentResult = {
  outcome: Receipt["outcome"];
  shared: string[];
  message?: string;
  canRetry?: boolean;
  underAge?: boolean;
  returnTo?: string | null;
};

/** The extension asks for itself, so the record names the site it is used on. */
const askedBy = ({ verifier, siteOrigin }: WalletRequestResponse) => ({
  verifierName: verifier.name,
  verifierDomain: siteOrigin ? hostOf(siteOrigin) : verifier.domain,
});

/** Why the request cannot be answered. `retry` offers to load it again. */
interface Notice {
  tone: "warn" | "bad";
  title: string;
  text: string;
  retry?: boolean;
}
const EXPIRED: Notice = {
  tone: "warn",
  title: "Expired",
  text: "This request has expired. Ask for a new QR.",
};
const OUTSIDE_POLICY: Notice = {
  tone: "bad",
  title: "Do not share",
  text: "This request asks for more than its stated purpose allows. Do not share.",
};
const CHECKING: Notice = {
  tone: "warn",
  title: "Being checked",
  text: "This request is being checked…",
};

function noticeFor(error: unknown): Notice {
  const code = error instanceof ApiError ? error.code : "INTERNAL";
  switch (code) {
    case "NOT_FOUND":
      return { tone: "warn", title: "Not found", text: "Request not found" };
    case "REQUEST_ALREADY_USED":
    case "REQUEST_ATTEMPTS_EXHAUSTED":
      return { tone: "warn", title: "Already used", text: "This request was already used" };
    case "REQUEST_EXPIRED":
      return EXPIRED;
    default:
      return { tone: "warn", title: "Something went wrong", text: messageOf(error), retry: true };
  }
}

/** "You will share N item(s): <labels>" (SPEC §9.10 step 5). */
function shareSummary(names: string[]): string {
  const labels = names.map(claimLabel).join(", ");
  return `You will share ${names.length} ${names.length === 1 ? "item" : "items"}: ${labels}`;
}

export default function WalletConsentPage() {
  const params = useParams<{ requestId: string }>();
  const router = useRouter();
  const requestId = params.requestId;

  const credentials = useCredentials();
  const status = useWalletStore((s) => s.status);
  const addOpenRequest = useWalletStore((s) => s.addOpenRequest);
  const dropOpenRequest = useWalletStore((s) => s.dropOpenRequest);
  const finishRequest = useWalletStore((s) => s.finishRequest);
  const present = useWalletStore((s) => s.present);
  const unlocked = status === "UNLOCKED";
  const synced = useIsSynced();

  const [request, setRequest] = useState<WalletRequestResponse | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [matching, setMatching] = useState<VaultCredential[]>([]);
  const [selectedCredId, setSelectedCredId] = useState<string>("");
  const [selectedOptional, setSelectedOptional] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ConsentResult | null>(null);

  const finish = useCallback(
    async (
      req: WalletRequestResponse,
      outcome: Receipt["outcome"],
      code: string,
      disclosedClaimNames: string[],
      credentialId: string | null,
    ) => {
      try {
        await finishRequest({
          requestId: req.requestId,
          ...askedBy(req),
          purpose: req.purpose,
          disclosedClaimNames,
          outcome,
          code,
          credentialId,
        });
      } catch {
        // The answer is already given; a missing local record must not hide its result.
      }
    },
    [finishRequest],
  );

  /** Loads the request, checks it against its policy and finds the credentials that fit. */
  const load = useCallback(async (): Promise<void> => {
    try {
      const req = await fetchRequest(requestId);
      if (req.state === "VERIFYING") {
        setNotice(CHECKING);
        return;
      }
      if (!(await followsPolicy(req))) {
        setNotice(OUTSIDE_POLICY);
        return;
      }
      const vault = useWalletStore.getState().vault;
      if (!vault) return;
      setMatching(await matchCredentials(vault.credentials, req));
      setRequest(req);
      setNotice(null);
      await addOpenRequest({
        requestId: req.requestId,
        ...askedBy(req),
        purpose: req.purpose,
        expiresAt: req.expiresAt,
        openedAt: new Date().toISOString(),
      });
    } catch (e) {
      const next = noticeFor(e);
      setNotice(next);
      if (!next.retry) await dropOpenRequest(requestId).catch(() => undefined);
    }
  }, [requestId, addOpenRequest, dropOpenRequest]);

  useEffect(() => {
    if (unlocked) void load();
  }, [unlocked, load]);

  // While someone else's answer is being checked, ask again until it is done.
  useEffect(() => {
    if (notice !== CHECKING) return;
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [notice, load]);

  const returnTo = result?.returnTo;
  const toWebsite = request?.channel === "REDIRECT";
  // After "Decline" on a website's request the holder chooses where to go; "Back to Wallet" always
  // stops the return, also while the next page still loads.
  const [staying, setStaying] = useState(false);
  const returnsAlone = !staying && !(toWebsite && result?.outcome === "DECLINED");
  useEffect(() => {
    if (!returnTo || !returnsAlone) return;
    const timer = window.setTimeout(() => window.location.assign(returnTo), RETURN_MS);
    return () => window.clearTimeout(timer);
  }, [returnTo, returnsAlone]);

  const handleExpire = useCallback(() => {
    if (!request || result || submitting) return;
    setNotice(EXPIRED);
    void finish(request, "EXPIRED", "REQUEST_EXPIRED", [], null);
  }, [request, result, submitting, finish]);

  // A credential removed in another tab is no longer a choice.
  const matchingCredentials = matching.filter((m) => credentials.some((c) => c.id === m.id));
  const chosenCredential =
    matchingCredentials.find((c) => c.id === selectedCredId) ?? matchingCredentials[0];
  const chosenClaims = chosenCredential?.claims;

  const disclose = useMemo(
    () => (request ? [...request.requiredClaims, ...selectedOptional] : []),
    [request, selectedOptional],
  );
  // Only what the chosen credential holds can be offered.
  const optionalClaims = (request?.optionalClaims ?? []).filter((c) => c in (chosenClaims ?? {}));
  const neverSharedLabels = Object.keys(chosenClaims ?? {})
    .filter((name) => !disclose.includes(name))
    .map(claimLabel);
  const verifierVerified = request !== null && mayAnswer(request);

  function chooseCredential(id: string) {
    setSelectedCredId(id);
    // An optional claim of the old choice may not exist in the new one.
    setSelectedOptional([]);
  }
  function toggleOptional(key: string, checked: boolean) {
    setSelectedOptional((prev) =>
      checked ? (prev.includes(key) ? prev : [...prev, key]) : prev.filter((k) => k !== key),
    );
  }

  async function handleApprove() {
    if (submitting || !request || !verifierVerified || !chosenCredential) return;
    setSubmitting(true);
    const credential = chosenCredential;
    try {
      const answer = await sendProof(request, disclose, (proof) => present(credential.id, proof));
      const { outcome, code, retryAllowed } = answer;
      const accepted = outcome === "VERIFIED" || outcome === "INCOMPLETE";
      const shared = accepted ? answer.disclosedClaimNames : [];
      const message =
        outcome === "UNABLE_TO_VERIFY"
          ? `The checks could not be completed. Nothing was accepted.${
              retryAllowed ? "" : " Ask the verifier for a new request."
            }`
          : outcome === "REJECTED"
            ? `The verifier could not accept this proof. ${messageForCode(code)}`
            : messageForCode(code);
      if (!retryAllowed) await finish(request, outcome, code, shared, credential.id);
      setResult({
        outcome,
        shared,
        message,
        canRetry: retryAllowed,
        underAge: shared.includes("ageOver18") && credential.claims.ageOver18 === false,
        returnTo: checkReturnTo(request, answer.returnTo, platformOrigin()),
      });
    } catch (e) {
      if (e instanceof ApiError && e.code === "REQUEST_BUSY") setNotice(CHECKING);
      else {
        const next = noticeFor(e);
        setNotice(next);
        if (next === EXPIRED) await finish(request, "EXPIRED", "REQUEST_EXPIRED", [], null);
      }
    }
    setSubmitting(false);
  }

  async function handleDecline() {
    if (submitting || !request) return;
    setSubmitting(true);
    try {
      const { returnTo } = await declineRequest(request.requestId);
      await finish(request, "DECLINED", "HOLDER_DECLINED", [], null);
      setResult({
        outcome: "DECLINED",
        shared: [],
        returnTo: checkReturnTo(request, returnTo, platformOrigin()),
      });
    } catch (e) {
      setNotice(noticeFor(e));
    }
    setSubmitting(false);
  }

  return (
    <WalletShell
      focused
      backHref="/wallet"
      titlePill={request ? `Request · ${request.verifier.name}` : "Request"}
      maxWidth="lg"
    >
      {result && request ? (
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
                  ? `Sent to ${request.verifier.name}`
                  : result.outcome === "DECLINED"
                    ? "Nothing was shared."
                    : result.message ?? "Check failed."}
              </p>
            </div>

            {result.outcome === "VERIFIED" && result.shared.length > 0 && (
              <div className="w-full border-t border-line/10 pt-4">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  You shared:
                </p>
                <ul className="mt-2 divide-y divide-line/10">
                  {result.shared.map((name) => (
                    <li
                      key={name}
                      className="flex items-center justify-between gap-3 py-2 text-[14.5px] text-ink"
                    >
                      <span className="inline-flex items-center gap-2">
                        <CheckIcon size={15} className="text-ok" />
                        <span>{claimLabel(name)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.outcome === "VERIFIED" && result.underAge && (
              <Banner tone="warn" className="w-full">
                You proved your age status accurately as under 18. The verifier receives{" "}
                <strong className="font-semibold">outcome: VERIFIED</strong> with{" "}
                <span className="font-mono">ageOver18: false</span>.
              </Banner>
            )}

            <p className="text-[13px] leading-[19px] text-muted">
              {synced
                ? "A record is saved in Activity. Encrypted, and synced to your devices. ProofPass cannot read what you shared."
                : "A record is saved in Activity only on this device. ProofPass servers do not keep a list of what you shared."}
            </p>

            <div className="flex flex-wrap gap-2">
              {result.canRetry && (
                <Button variant="primary" onClick={() => setResult(null)}>
                  Try again
                </Button>
              )}
              {returnTo ? (
                <>
                  <Button variant="obsidian" onClick={() => window.location.assign(returnTo)}>
                    {toWebsite ? "Return to site" : "Return now"}
                  </Button>
                  <LinkButton href="/wallet" variant="secondary" onClick={() => setStaying(true)}>
                    Back to Wallet
                  </LinkButton>
                </>
              ) : (
                <Button variant="obsidian" onClick={() => router.replace("/wallet")}>
                  Done
                </Button>
              )}
            </div>
          </div>
        </Card>
      ) : notice || !request ? (
        <Card surface="solid" padded="xl" className="flex flex-col gap-5 shadow-[0_12px_36px_rgb(26_26_26/0.08)]">
          <h1 className="font-display text-[26px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
            Verification request
          </h1>
          {notice ? (
            <>
              <Banner tone={notice.tone} title={notice.title}>
                {notice.text}
              </Banner>
              <div className="flex flex-col gap-2">
                {notice.retry && (
                  <Button variant="primary" size="lg" fullWidth onClick={() => void load()}>
                    Try again
                  </Button>
                )}
                <LinkButton href="/wallet" variant="ghost" fullWidth>
                  Back to wallet
                </LinkButton>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3 text-[14px] text-muted">
              <span className="inline-block h-6 w-6 rounded-full border-2 border-ink/20 border-t-accent spin-soft" />
              <p>Loading the request…</p>
            </div>
          )}
        </Card>
      ) : (
        /* Solid white ConsentScreen matching ./pngs/C-wallet/page-15.png */
        <Card surface="solid" padded="xl" className="flex flex-col gap-5 shadow-[0_12px_36px_rgb(26_26_26/0.08)]">
          <h1 className="font-display text-[26px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
            Verification request
          </h1>

          {verifierVerified && request.siteOrigin ? (
            <ExtensionBadge site={hostOf(request.siteOrigin)} />
          ) : (
            <VerifierBadge
              name={request.verifier.name}
              domain={request.verifier.domain}
              verified={verifierVerified}
            />
          )}

          <div>
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
              Purpose
            </p>
            <p className="mt-1 font-display text-[21px] font-semibold leading-[26px] text-ink">
              {request.purpose}
            </p>
          </div>

          {/* Live obsidian share summary */}
          <div className="flex items-center gap-2.5 rounded-[10px] bg-ink px-4 py-3 text-[13.5px] font-medium text-white">
            <ShieldCheckIcon size={17} className="text-white" />
            <span>{shareSummary(disclose)}</span>
          </div>

          {matchingCredentials.length === 0 ? (
            <Banner tone="bad" title="No matching credential">
              You don&apos;t have a credential this request needs. Accepted:{" "}
              {request.vcts.map((vct) => VCT_DISPLAY_NAMES[vct]).join(", ")}.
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
                          onChange={() => chooseCredential(cred.id)}
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <p className="text-[14.5px] font-semibold text-ink">
                            {VCT_DISPLAY_NAMES[cred.vct]} · {cred.issuerName}
                          </p>
                          <p className="mt-0.5 font-mono text-[12px] text-muted">
                            {hostOf(cred.iss)} · added {formatShortDate(cred.addedAt)}
                          </p>
                          {cred.source === "DOCUMENT_BRIDGE" && (
                            <DocumentAssurance
                              evidence={cred.evidence}
                              nameMatch={cred.nameMatch}
                              className="mt-1"
                            />
                          )}
                          {request.requiredClaims.includes("ageOver18") && (
                            <p className="mt-1 text-[12.5px] text-ink/80">
                              Will report:{" "}
                              <span className="font-mono font-semibold">
                                {formatDisclosedValue("ageOver18", cred.claims.ageOver18)}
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
                      label={claimLabel(key)}
                      checked={true}
                      required
                      onChange={() => {}}
                    />
                  ))}
                </div>
              </div>

              {/* Optional claims (default off) */}
              {optionalClaims.length > 0 && (
                <div className="border-t border-line/10 pt-3">
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Optional
                  </p>
                  <div className="divide-y divide-line/10">
                    {optionalClaims.map((key) => (
                      <Toggle
                        key={key}
                        label={claimLabel(key)}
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
            <Countdown expiresAt={request.expiresAt} onExpire={handleExpire} />
          </div>

          <div className="rounded-[10px] border border-dashed border-ink/25 bg-bg/50 px-4 py-3 text-[13px] font-medium text-ink">
            Once shared, information cannot be taken back.
          </div>

          <div className="flex flex-col gap-2">
            {verifierVerified && matchingCredentials.length > 0 && (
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
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              disabled={submitting}
              onClick={() => void handleDecline()}
            >
              Decline
            </Button>
            {/* Leaving is not an answer: the request stays in Activity until it expires. */}
            <LinkButton href="/wallet" variant="ghost" fullWidth>
              Back to Wallet
            </LinkButton>
          </div>
        </Card>
      )}
    </WalletShell>
  );
}
