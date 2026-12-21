"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { WalletShell } from "@/components/WalletShell";
import { Banner, Button, Card, Field, LinkButton } from "@/components/ui";
import { useWalletStore } from "@/lib/store";
import type { StoredCredential } from "@/lib/types";

function WalletPaperInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const addCredential = useWalletStore((s) => s.addCredential);
  const showToast = useWalletStore((s) => s.showToast);

  const docId = searchParams.get("doc") ?? "doc-dce-deg-2026";
  const issOrigin = searchParams.get("iss") ?? "demo-college.example";

  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const normalized = code.trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalized)) {
      setError("Enter the 8-character code printed on the paper (e.g. K7M2-9P4Q).");
      return;
    }

    setLoading(true);
    const cred: StoredCredential = {
      id: `cred-paper-${docId}-${Date.now()}`,
      type: "Degree",
      title: "Degree",
      issuerName: issOrigin.includes("corp")
        ? "Demo Corp Technologies"
        : issOrigin.includes("builders")
          ? "Demo Builders Club"
          : "Demo College of Engineering",
      issuerOrigin: issOrigin.replace(/^https?:\/\//, ""),
      issuerKind: issOrigin.includes("corp")
        ? "EMPLOYER"
        : issOrigin.includes("builders")
          ? "COMMUNITY"
          : "COLLEGE",
      kid: "dce-2026-01",
      statusIndex: 1120,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000).toISOString(),
      addedAt: new Date().toISOString(),
      source: "PAPER_CLAIMED",
      holderRef: docId,
      claims: {
        degreeAwarded: "B.E. Computer Engineering",
        graduationYear: "2026",
        institutionName: "Demo College of Engineering",
        programme: "Computer Engineering",
      },
      sdJwtDigest: `sha256:paper-${docId}`,
    };

    await addCredential(cred, issOrigin.replace(/^https?:\/\//, ""));
    setLoading(false);
    showToast("Printed certificate added to your wallet");
    router.replace("/wallet");
  }

  return (
    <WalletShell
      focused
      backHref="/wallet/scan"
      titlePill="Paper certificate"
      maxWidth="lg"
    >
      <Card surface="solid" padded="xl" className="shadow-[0_12px_36px_rgb(26_26_26/0.08)]">
        <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
          Digitise printed copy
        </p>
        <h1 className="mt-1 font-display text-[26px] font-bold leading-[32px] tracking-[-0.02em] text-ink">
          Claim printed certificate
        </h1>
        <p className="mt-2 text-[14.5px] leading-[21px] text-muted">
          Enter the one-time code printed below the QR code on document{" "}
          <span className="font-mono text-[13px] text-ink">{docId}</span>.
        </p>

        <form onSubmit={handleClaim} className="mt-5 flex flex-col gap-4">
          <Field
            label="Claim code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="K7M2-9P4Q"
            helper="For mock demo, any XXXX-XXXX code works (e.g. K7M2-9P4Q)."
            className="font-mono text-[16px] tracking-[0.12em] uppercase"
          />

          {error && <Banner tone="bad">{error}</Banner>}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" loading={loading}>
              Add to my wallet
            </Button>
            <LinkButton href="/wallet/scan" variant="secondary">
              Cancel
            </LinkButton>
          </div>
        </form>
      </Card>
    </WalletShell>
  );
}

export default function WalletPaperPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <WalletPaperInner />
    </Suspense>
  );
}
