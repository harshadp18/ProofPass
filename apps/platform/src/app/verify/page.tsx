"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { VerifierNav } from "@/components/VerifierNav";
import { Button, Card, Pill } from "@/components/ui";
import { ScanIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { ALL_POLICIES, getPolicyById } from "@/lib/policies";
import { CLAIM_LABELS } from "@/lib/types";
import type { ClaimKey, PolicyId } from "@/lib/types";

export default function VerifierNewRequestPage() {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<PolicyId>("student-discount");
  const [selectedOptional, setSelectedOptional] = useState<ClaimKey[]>([]);

  const selectedPolicy = getPolicyById(selectedId);

  function selectPolicy(id: PolicyId) {
    setSelectedId(id);
    setSelectedOptional([]);
  }

  function toggleOptional(key: ClaimKey) {
    setSelectedOptional((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  function handleCreate(policyId: PolicyId = selectedId) {
    const id = `req-${policyId}-${Date.now().toString(36).slice(-4)}`;
    router.push(`/verify/requests/${encodeURIComponent(id)}?policy=${encodeURIComponent(policyId)}`);
  }

  return (
    <VerifierNav>
      <div className="flex flex-col gap-6">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            Verify / New request
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
            New verification request
          </h1>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px] lg:items-start">
          {/* 01 Choose a purpose — all 9 policies */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-[11px] font-semibold text-muted num">01</span>
              <h2 className="font-display text-[17px] font-semibold text-ink">
                Choose a purpose
              </h2>
            </div>

            <div className="flex flex-col gap-3">
              {ALL_POLICIES.map((policy) => {
                const active = policy.id === selectedId;
                return (
                  <div
                    key={policy.id}
                    onClick={() => selectPolicy(policy.id)}
                    role="radio"
                    tabIndex={0}
                    aria-checked={active}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        selectPolicy(policy.id);
                      }
                    }}
                    className={cn(
                      "cursor-pointer rounded-[12px] border bg-card p-5 transition-all duration-150",
                      active
                        ? "border-accent border-l-[3px] border-l-accent bg-accent/[0.02] shadow-[0_6px_20px_rgb(26_26_26/0.05)]"
                        : "border-line/12 hover:border-line/35",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "mt-1 inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border",
                          active ? "border-accent" : "border-ink/35",
                        )}
                      >
                        {active && <span className="h-2.5 w-2.5 rounded-full bg-accent" />}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="font-display text-[19px] font-semibold leading-[24px] text-ink">
                            {policy.title}
                          </h3>
                          <span className="font-mono text-[12px] text-muted">
                            {policy.id}
                          </span>
                        </div>

                        <p className="mt-1 text-[14px] text-muted">{policy.description}</p>
                        <p className="mt-1.5 text-[12.5px] font-medium text-ink/80">
                          Accepts: <span className="text-ink">{policy.acceptsLabel}</span>
                        </p>

                        <div className="mt-3 flex flex-col gap-2.5 border-t border-line/10 pt-3">
                          <div>
                            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                              Will ask for
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {policy.requiredClaims.map((c) => (
                                <Pill key={c} tone="accent" size="sm">
                                  {CLAIM_LABELS[c]} (required)
                                </Pill>
                              ))}
                            </div>
                          </div>

                          {policy.optionalClaims.length > 0 && (
                            <div>
                              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                                May ask for
                              </p>
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {policy.optionalClaims.map((c) => {
                                  const on = active && selectedOptional.includes(c);
                                  return (
                                    <button
                                      key={c}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (!active) selectPolicy(policy.id);
                                        toggleOptional(c);
                                      }}
                                      className={cn(
                                        "inline-flex min-h-[34px] cursor-pointer items-center rounded-full border px-3 text-[12px] font-semibold transition-colors",
                                        on
                                          ? "border-accent bg-accent text-white"
                                          : "border-line/18 bg-card text-ink hover:border-line/40",
                                      )}
                                    >
                                      {CLAIM_LABELS[c]}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div>
                            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                              Never asked
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {policy.forbiddenClaims.length > 0 ? (
                                policy.forbiddenClaims.map((c) => (
                                  <span
                                    key={c}
                                    className="rounded-full border border-ink/12 bg-bg px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-muted line-through"
                                  >
                                    {CLAIM_LABELS[c]}
                                  </span>
                                ))
                              ) : (
                                <span className="text-[12px] text-muted">—</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Phone only (< md): Create request directly from the purpose card */}
                    <div className="mt-4 border-t border-line/10 pt-3.5 md:hidden">
                      <Button
                        variant={active ? "primary" : "secondary"}
                        size="md"
                        fullWidth
                        icon={<ScanIcon size={16} />}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCreate(policy.id);
                        }}
                      >
                        Create request and QR
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 02 Review sticky summary */}
          <aside className="lg:sticky lg:top-24">
            <Card surface="solid" padded="lg" className="flex flex-col gap-4">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] font-semibold text-muted num">02</span>
                <h2 className="font-display text-[17px] font-semibold text-ink">Review</h2>
              </div>

              <dl className="divide-y divide-line/10 text-[13.5px]">
                <div className="py-2.5">
                  <dt className="text-muted">Purpose</dt>
                  <dd className="mt-0.5 font-semibold text-ink">{selectedPolicy.title}</dd>
                </div>
                <div className="py-2.5">
                  <dt className="text-muted">Accepts</dt>
                  <dd className="mt-0.5 text-ink">{selectedPolicy.acceptsLabel}</dd>
                </div>
                <div className="py-2.5">
                  <dt className="text-muted">Will ask for</dt>
                  <dd className="mt-1.5 flex flex-wrap gap-1.5">
                    {selectedPolicy.requiredClaims.map((c) => (
                      <Pill key={c} tone="accent" size="sm">
                        {CLAIM_LABELS[c]} (required)
                      </Pill>
                    ))}
                  </dd>
                </div>
                <div className="py-2.5">
                  <dt className="text-muted">May ask for</dt>
                  <dd className="mt-0.5 text-ink">
                    {selectedOptional.length > 0
                      ? selectedOptional.map((c) => CLAIM_LABELS[c]).join(", ")
                      : "None selected"}
                  </dd>
                </div>
                <div className="py-2.5">
                  <dt className="text-muted">Expires</dt>
                  <dd className="mt-0.5 font-mono text-[12.5px] font-semibold text-ink num">
                    05:00 after creation
                  </dd>
                </div>
              </dl>

              <Button
                variant="primary"
                size="lg"
                fullWidth
                icon={<ScanIcon size={18} />}
                onClick={() => handleCreate(selectedPolicy.id)}
              >
                Create request and QR
              </Button>

              <p className="text-[12.5px] leading-[18px] text-muted">
                The holder sees exactly this list and chooses. You never receive their whole document.
              </p>
            </Card>
          </aside>
        </div>
      </div>
    </VerifierNav>
  );
}
