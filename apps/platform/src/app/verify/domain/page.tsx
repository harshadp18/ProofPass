"use client";

import { VerifyDomainResponse, type DomainChallenge } from "@proofpass/core/api/platform";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { VerifierNav } from "@/components/VerifierNav";
import { Banner, Button, Card, LinkButton, Pill, Toast } from "@/components/ui";
import { ApiError, apiFetch, messageOf } from "@/lib/api-client";
import { ME } from "@/lib/portal-query";
import { useSession } from "@/lib/session";

export default function VerifierDomainPage() {
  return (
    <VerifierNav>
      <Domain />
    </VerifierNav>
  );
}

function Domain() {
  const { user } = useSession("VERIFIER");
  const client = useQueryClient();
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const check = useMutation({
    mutationFn: (method: "DNS" | "HTTP") =>
      apiFetch("/api/v1/verifiers/verify-domain", {
        method: "POST",
        body: { method },
        schema: VerifyDomainResponse,
      }),
    onSuccess: () => {
      setToastMsg("Domain verified");
      return client.invalidateQueries({ queryKey: ME });
    },
  });
  if (!user?.verifier) return null;
  const { name, domain, state } = user.verifier;

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setToastMsg(`${label} copied`);
    } catch {
      setToastMsg("Copy unavailable in this browser");
    }
  }

  return (
    <>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Verify / Domain
            </p>
            <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
              {state === "PENDING_DOMAIN" ? "Verify your domain" : "Your organisation"}
            </h1>
            <p className="mt-1 text-[15px] text-muted">
              {state === "PENDING_DOMAIN" ? (
                <>
                  Prove that {name} controls{" "}
                  <span className="font-mono text-[13.5px] text-ink">{domain}</span>. Use either
                  method.
                </>
              ) : (
                <>
                  {name} · <span className="font-mono text-[13.5px] text-ink">{domain}</span>
                </>
              )}
            </p>
          </div>
          <Pill tone={state === "ACTIVE" ? "ok" : "warn"}>
            {state === "ACTIVE"
              ? "Approved"
              : state === "PENDING_APPROVAL"
                ? "Waiting for approval"
                : "Pending domain"}
          </Pill>
        </div>

        {state === "PENDING_APPROVAL" && (
          <>
            <Banner tone="info" title="Waiting for approval">
              A ProofPass admin approves every new organisation. After that you can create requests here.
              {domain.endsWith(".example") &&
                " This is a sample domain that nobody can own, so wallets will warn their holders that your organisation is not verified."}
            </Banner>
            <div>
              <Button
                variant="secondary"
                onClick={() => void client.invalidateQueries({ queryKey: ME })}
              >
                Check again
              </Button>
            </div>
          </>
        )}
        {state === "ACTIVE" && (
          <div>
            <LinkButton href="/verify" variant="obsidian">
              New request
            </LinkButton>
          </div>
        )}
        {check.error && (
          <Banner tone={isNotFound(check.error) ? "warn" : "bad"}>{messageOf(check.error)}</Banner>
        )}
        {user.challenge && (
          <Challenge
            challenge={user.challenge}
            checking={check.isPending ? check.variables : null}
            onCheck={check.mutate}
            onCopy={copy}
          />
        )}
      </div>

      <Toast message={toastMsg} onDismiss={() => setToastMsg(null)} />
    </>
  );
}

const isNotFound = (e: unknown) => e instanceof ApiError && e.code === "DOMAIN_CHALLENGE_NOT_FOUND";

function Challenge({
  challenge: { dnsName, dnsValue, httpUrl, httpBody },
  checking,
  onCheck,
  onCopy: copy,
}: {
  challenge: DomainChallenge;
  checking: "DNS" | "HTTP" | null;
  onCheck: (method: "DNS" | "HTTP") => void;
  onCopy: (text: string, label: string) => Promise<void>;
}) {
  return (
    <>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Card surface="solid" padded="xl" className="flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-muted">A</span>
              <h2 className="font-display text-[17px] font-semibold text-ink">DNS record</h2>
              <Pill tone="neutral" size="sm">TXT</Pill>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-ink">Name</span>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={dnsName}
                  aria-label="DNS record name"
                  className="min-h-[44px] flex-1 rounded-[8px] border border-line/15 bg-bg px-3 font-mono text-[12.5px] text-ink"
                />
                <Button variant="secondary" onClick={() => void copy(dnsName, "DNS name")}>
                  Copy
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-ink">Value</span>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={dnsValue}
                  aria-label="DNS record value"
                  className="min-h-[44px] flex-1 rounded-[8px] border border-line/15 bg-bg px-3 font-mono text-[12.5px] text-ink"
                />
                <Button variant="secondary" onClick={() => void copy(dnsValue, "DNS value")}>
                  Copy
                </Button>
              </div>
            </div>

            <div className="pt-1">
              <Button variant="obsidian" loading={checking === "DNS"} disabled={checking !== null} onClick={() => onCheck("DNS")}>
                Check DNS
              </Button>
            </div>
          </Card>

          <Card surface="solid" padded="xl" className="flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-muted">B</span>
              <h2 className="font-display text-[17px] font-semibold text-ink">
                File on your website
              </h2>
              <Pill tone="neutral" size="sm">HTTP</Pill>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-ink">URL</span>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={httpUrl}
                  aria-label="HTTP challenge URL"
                  className="min-h-[44px] flex-1 rounded-[8px] border border-line/15 bg-bg px-3 font-mono text-[12px] text-ink"
                />
                <Button variant="secondary" onClick={() => void copy(httpUrl, "URL")}>
                  Copy
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-ink">Body</span>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={httpBody}
                  aria-label="HTTP challenge body"
                  className="min-h-[44px] flex-1 rounded-[8px] border border-line/15 bg-bg px-3 font-mono text-[12.5px] text-ink"
                />
                <Button variant="secondary" onClick={() => void copy(httpBody, "Body")}>
                  Copy
                </Button>
              </div>
            </div>

            <p className="text-[13px] text-muted">
              Serve the file over HTTPS as text/plain with exactly this body.
            </p>

            <div className="mt-auto pt-1">
              <Button variant="obsidian" loading={checking === "HTTP"} disabled={checking !== null} onClick={() => onCheck("HTTP")}>
                Check file
              </Button>
            </div>
          </Card>
        </div>

        <p className="text-[13px] text-muted">
          Next: after the domain is verified, the account waits for ProofPass approval in the Admin portal.
        </p>
    </>
  );
}
