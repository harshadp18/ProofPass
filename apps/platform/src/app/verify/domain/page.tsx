"use client";

import { useEffect, useState } from "react";
import { VerifierNav } from "@/components/VerifierNav";
import { Banner, Button, Card, Pill, Toast } from "@/components/ui";
import { usePortalStore } from "@/lib/portal-store";

export default function VerifierDomainPage() {
  const verifierOrgName = usePortalStore((s) => s.verifierOrgName);
  const verifierDomain = usePortalStore((s) => s.verifierDomain);
  const verified = usePortalStore((s) => s.verifierDomainVerified);
  const hydrateDomainVerified = usePortalStore((s) => s.hydrateDomainVerified);
  const markDomainVerified = usePortalStore((s) => s.markDomainVerified);

  const [dnsChecked, setDnsChecked] = useState(false);
  const [checkingDns, setCheckingDns] = useState(false);
  const [checkingHttp, setCheckingHttp] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    hydrateDomainVerified();
  }, [hydrateDomainVerified]);

  const dnsName = `_proofpass-challenge.${verifierDomain}`;
  const dnsValue = "proofpass-verify=Q7v2Lk9xR3mT8pW1nY4cZa";
  const httpUrl = `https://${verifierDomain}/.well-known/proofpass-challenge.txt`;

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setToastMsg(`${label} copied`);
    } catch {
      setToastMsg("Copy unavailable in this browser");
    }
  }

  function handleCheckDns() {
    setCheckingDns(true);
    window.setTimeout(() => {
      setCheckingDns(false);
      if (dnsChecked) {
        markDomainVerified();
        setToastMsg("Domain verified via DNS");
      } else {
        setDnsChecked(true);
      }
    }, 350);
  }

  function handleCheckHttp() {
    setCheckingHttp(true);
    window.setTimeout(() => {
      setCheckingHttp(false);
      markDomainVerified();
      setToastMsg("Domain verified via HTTP file");
    }, 350);
  }

  return (
    <VerifierNav>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Verify / Domain
            </p>
            <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
              Verify your domain
            </h1>
            <p className="mt-1 text-[15px] text-muted">
              Prove that {verifierOrgName} controls{" "}
              <span className="font-mono text-[13.5px] text-ink">{verifierDomain}</span>. Use
              either method.
            </p>
          </div>
          <Pill tone={verified ? "ok" : "warn"}>
            {verified ? "Domain verified" : "Pending domain"}
          </Pill>
        </div>

        {verified && (
          <Banner tone="ok" title="Domain ownership verified">
            <span className="font-mono">{verifierDomain}</span> is verified and persists across reloads for this session. After admin approval, your organisation appears as{" "}
            <strong className="font-semibold">Verified domain</strong> inside user wallets.
          </Banner>
        )}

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

            {!verified && dnsChecked && (
              <Banner tone="warn">
                Record not found yet. Click Check DNS again (mock confirms on 2nd check) or verify via HTTP file.
              </Banner>
            )}

            <div className="pt-1">
              <Button variant="obsidian" loading={checkingDns} onClick={handleCheckDns}>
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
                  value={dnsValue}
                  aria-label="HTTP challenge body"
                  className="min-h-[44px] flex-1 rounded-[8px] border border-line/15 bg-bg px-3 font-mono text-[12.5px] text-ink"
                />
                <Button variant="secondary" onClick={() => void copy(dnsValue, "Body")}>
                  Copy
                </Button>
              </div>
            </div>

            <p className="text-[13px] text-muted">
              Serve the file over HTTPS with exactly this body.
            </p>

            <div className="mt-auto pt-1">
              <Button variant="obsidian" loading={checkingHttp} onClick={handleCheckHttp}>
                Check file
              </Button>
            </div>
          </Card>
        </div>

        <p className="text-[13px] text-muted">
          Next: after the domain is verified, the account waits for ProofPass approval in the Admin portal.
        </p>
      </div>

      <Toast message={toastMsg} onDismiss={() => setToastMsg(null)} />
    </VerifierNav>
  );
}
