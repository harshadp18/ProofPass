"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AdminNav } from "@/components/AdminNav";
import { Banner, Button, Card, Field } from "@/components/ui";
import { CheckIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { usePortalStore } from "@/lib/portal-store";
import type { IssuerKind } from "@/lib/types";

const MOCK_KEYS = [
  { kid: "dce-2026-01", hash: "0x6b1f0c9e4a2d7b3c8e5f1a0d9c2b7e4f3a6d1c8b5e9f2a7d0c3b6e1f4a8d2c5b" },
  { kid: "dce-2025-02", hash: "0x2e7a9d4c1b8f3e6a5d0c7b2f9e4a1d8c3b6f0e5a2d9c4b7e1f8a3d6c0b5e2f9a" },
];

export default function RegisterIssuerWizardPage() {
  const router = useRouter();
  const registerIssuer = usePortalStore((s) => s.registerIssuer);

  const [origin, setOrigin] = useState("https://demo-college.example");
  const [fetched, setFetched] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [selectedKid, setSelectedKid] = useState(MOCK_KEYS[0]!.kid);
  const [name, setName] = useState("Demo College of Engineering");
  const [kind, setKind] = useState<IssuerKind>("COLLEGE");
  const [controller, setController] = useState("0x4f3a8B21c0dE77a1F9e2b3C4d5E6f7a8B9c09c21");
  const [registering, setRegistering] = useState(false);
  const [doneTx, setDoneTx] = useState<string | null>(null);

  function handleFetch() {
    setFetching(true);
    window.setTimeout(() => {
      setFetching(false);
      setFetched(true);
    }, 350);
  }

  function handleRegister() {
    setRegistering(true);
    window.setTimeout(() => {
      const rec = registerIssuer({
        name: name.trim(),
        origin: origin.trim(),
        kind,
        kid: selectedKid,
        controller: controller.trim(),
      });
      setRegistering(false);
      setDoneTx(rec.txHash);
    }, 650);
  }

  return (
    <AdminNav>
      <div className="mx-auto max-w-2xl flex flex-col gap-6">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            Admin / Issuers / New
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
            Register issuer
          </h1>
        </div>

        <Card surface="solid" padded="xl" className="flex flex-col gap-7">
          {/* Step 01 */}
          <section className="flex gap-4">
            <span
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-[12px] font-semibold",
                fetched ? "bg-ok text-white" : "bg-accent text-white",
              )}
            >
              {fetched ? <CheckIcon size={15} /> : "01"}
            </span>
            <div className="flex-1 flex flex-col gap-3">
              <h2 className="font-display text-[17px] font-semibold text-ink">
                Issuer origin
              </h2>
              <Field
                label="Issuer origin"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                helper="Enter the origin only, for example https://college.example"
                className="font-mono text-[13px]"
                rightSlot={
                  <Button variant="secondary" loading={fetching} onClick={handleFetch}>
                    Fetch metadata
                  </Button>
                }
              />
              {fetched && (
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-ok">
                  <CheckIcon size={14} />
                  <span>Metadata found · 2 keys</span>
                </p>
              )}
            </div>
          </section>

          {/* Step 02 */}
          <section className="flex gap-4 border-t border-line/10 pt-6">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent font-mono text-[12px] font-semibold text-white">
              02
            </span>
            <div className="flex-1 flex flex-col gap-4">
              <h2 className="font-display text-[17px] font-semibold text-ink">
                Key, name, kind and controller
              </h2>

              <fieldset className="flex flex-col gap-2">
                <legend className="text-[13px] font-medium text-ink">
                  Signing key (kid · bytes32)
                </legend>
                {MOCK_KEYS.map((key) => {
                  const active = key.kid === selectedKid;
                  return (
                    <label
                      key={key.kid}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 rounded-[10px] border p-3.5 transition-colors",
                        active ? "border-accent bg-accent/5" : "border-line/15 bg-card",
                      )}
                    >
                      <input
                        type="radio"
                        name="kid"
                        checked={active}
                        onChange={() => setSelectedKid(key.kid)}
                        className="mt-0.5"
                      />
                      <div className="min-w-0">
                        <p className="font-mono text-[13px] font-semibold text-ink">{key.kid}</p>
                        <p className="mt-0.5 break-all font-mono text-[11px] text-muted">
                          {key.hash}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </fieldset>

              <Field
                label="Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />

              <fieldset className="flex flex-col gap-2">
                <legend className="text-[13px] font-medium text-ink">Issuer kind</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(
                    [
                      { value: "COLLEGE", label: "College" },
                      { value: "EMPLOYER", label: "Employer" },
                      { value: "COMMUNITY", label: "Community" },
                    ] as const
                  ).map((opt) => {
                    const active = kind === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={cn(
                          "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[8px] border px-3 text-[13.5px] font-medium",
                          active ? "border-accent bg-accent/5 text-ink" : "border-line/15 text-muted",
                        )}
                      >
                        <input
                          type="radio"
                          name="issuer-kind"
                          checked={active}
                          onChange={() => setKind(opt.value)}
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <Field
                label="Controller address"
                value={controller}
                onChange={(e) => setController(e.target.value)}
                className="font-mono text-[12.5px]"
              />
            </div>
          </section>

          {/* Step 03 */}
          <section className="flex gap-4 border-t border-line/10 pt-6">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent font-mono text-[12px] font-semibold text-white">
              03
            </span>
            <div className="flex-1 flex flex-col gap-3">
              <h2 className="font-display text-[17px] font-semibold text-ink">
                Register on Base Sepolia
              </h2>
              <p className="text-[14px] text-muted">
                Writes the issuer, its signing key, kind, and controller to the ProofPass registry on Base Sepolia.
              </p>

              {doneTx ? (
                <div className="flex flex-col gap-3">
                  <Banner tone="ok" title="Issuer registered">
                    {name} ({kind}) is now active on Base Sepolia. Tx:{" "}
                    <span className="font-mono text-[12px]">{doneTx.slice(0, 14)}…</span>
                  </Banner>
                  <div>
                    <Button variant="obsidian" onClick={() => router.push("/admin")}>
                      View in Approvals
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="primary"
                    size="lg"
                    loading={registering}
                    disabled={!name.trim() || !origin.trim() || !controller.trim()}
                    onClick={handleRegister}
                  >
                    Register on Base Sepolia
                  </Button>
                  {registering && (
                    <span className="inline-flex items-center gap-2 text-[13px] text-muted">
                      <span className="h-2 w-2 rounded-full bg-accent pulse-dot" />
                      <span>Waiting for confirmation</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          </section>
        </Card>
      </div>
    </AdminNav>
  );
}
