"use client";

import { useRef, useState } from "react";
import { VerifierNav } from "@/components/VerifierNav";
import { Banner, Button, Field, Pill, Toast } from "@/components/ui";
import { ALL_POLICIES } from "@/lib/policies";
import { usePortalStore } from "@/lib/portal-store";
import { formatShortDate } from "@/lib/types";
import type { PolicyId } from "@/lib/types";

export default function VerifierApiKeysPage() {
  const apiKeys = usePortalStore((s) => s.apiKeys);
  const createApiKey = usePortalStore((s) => s.createApiKey);
  const revokeApiKey = usePortalStore((s) => s.revokeApiKey);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [name, setName] = useState("");
  const [selectedPolicies, setSelectedPolicies] = useState<PolicyId[]>(["age-over-18"]);
  const [secretOnce, setSecretOnce] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  function openDialog() {
    setName("");
    setSelectedPolicies(["age-over-18"]);
    setSecretOnce(null);
    dialogRef.current?.showModal();
  }

  function closeDialog() {
    setSecretOnce(null);
    dialogRef.current?.close();
  }

  function togglePolicy(id: PolicyId) {
    setSelectedPolicies((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    );
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || selectedPolicies.length === 0) return;
    const { secretOnce: generated } = createApiKey(name.trim(), selectedPolicies);
    setSecretOnce(generated);
  }

  async function copyKey() {
    if (!secretOnce) return;
    try {
      await navigator.clipboard.writeText(secretOnce);
      setToastMsg("API key copied");
    } catch {
      setToastMsg("Copy unavailable");
    }
  }

  return (
    <VerifierNav>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Verify / API keys
            </p>
            <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink">
              API keys
            </h1>
            <p className="mt-1 text-[14.5px] text-muted">
              Server-side keys allow partner websites like Demo Cinema to request ProofPass checks. Never put API keys in browser code.
            </p>
          </div>
          <Button variant="primary" onClick={openDialog}>
            Create API key
          </Button>
        </div>

        {/* Mobile (< md): Stacked API key cards — zero horizontal scrolling */}
        <ul className="flex flex-col gap-3 md:hidden" aria-label="API keys">
          {apiKeys.map((key) => (
            <li
              key={key.id}
              className="flex flex-col gap-3 rounded-[12px] border border-line/12 bg-card p-4 shadow-[0_1px_2px_rgb(26_26_26/0.03)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-[16px] font-semibold leading-[21px] text-ink">
                    {key.name}
                  </p>
                  <p className="mt-0.5 font-mono text-[12.5px] text-muted">
                    {key.prefix}…
                  </p>
                </div>
                <Pill tone={key.revoked ? "bad" : "ok"} size="sm">
                  {key.revoked ? "Revoked" : "Active"}
                </Pill>
              </div>

              <div className="rounded-[8px] border border-line/10 bg-bg/60 px-3 py-2">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Allowed policies
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {key.allowedPolicies.map((p) => (
                    <Pill key={p} tone="neutral" size="sm">
                      {p}
                    </Pill>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-line/10 pt-2.5">
                <span className="font-mono text-[11.5px] text-muted num">
                  Created {formatShortDate(key.createdAt)}
                </span>
                {!key.revoked ? (
                  <Button variant="danger" onClick={() => revokeApiKey(key.id)}>
                    Revoke
                  </Button>
                ) : (
                  <span className="text-[13px] text-muted">Revoked</span>
                )}
              </div>
            </li>
          ))}
        </ul>

        {/* Desktop/Tablet (md+): Existing table unchanged */}
        <div className="hidden overflow-x-auto rounded-[12px] border border-line/12 bg-card md:block">
          <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-line/10 bg-bg/60 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Prefix</th>
                <th className="px-4 py-3">Allowed policies</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/10">
              {apiKeys.map((key) => (
                <tr key={key.id}>
                  <td className="px-4 py-3.5 font-semibold text-ink">{key.name}</td>
                  <td className="px-4 py-3.5 font-mono text-[12.5px] text-ink">
                    {key.prefix}…
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap gap-1">
                      {key.allowedPolicies.map((p) => (
                        <Pill key={p} tone="neutral" size="sm">
                          {p}
                        </Pill>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-[12px] text-muted num whitespace-nowrap">
                    {formatShortDate(key.createdAt)}
                  </td>
                  <td className="px-4 py-3.5">
                    <Pill tone={key.revoked ? "bad" : "ok"} size="sm">
                      {key.revoked ? "Revoked" : "Active"}
                    </Pill>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    {!key.revoked ? (
                      <Button variant="danger" onClick={() => revokeApiKey(key.id)}>
                        Revoke
                      </Button>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          closeDialog();
        }}
        className="m-auto w-[min(calc(100%-32px),480px)] rounded-[16px] border border-line/15 bg-card p-6 text-ink shadow-[0_24px_64px_rgb(26_26_26/0.22)] backdrop:bg-ink/45 backdrop:backdrop-blur-[2px] enter-soft"
      >
        {secretOnce ? (
          <div className="flex flex-col gap-4">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                Shown once
              </p>
              <h2 className="mt-1 font-display text-[22px] font-bold text-ink">
                Copy your new API key
              </h2>
            </div>

            <Banner tone="warn">
              This is the only time this key will be shown. Store it in a server environment variable like <span className="font-mono">PARTNER_API_KEY</span>.
            </Banner>

            <div className="flex items-center gap-2">
              <input
                readOnly
                value={secretOnce}
                aria-label="Generated API key"
                className="min-h-[44px] flex-1 rounded-[8px] border border-line/15 bg-bg px-3 font-mono text-[12.5px] text-ink"
              />
              <Button variant="obsidian" onClick={() => void copyKey()}>
                Copy
              </Button>
            </div>

            <div className="flex justify-end">
              <Button variant="primary" onClick={closeDialog}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="flex flex-col gap-4">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                New API key
              </p>
              <h2 className="mt-1 font-display text-[22px] font-bold text-ink">
                Create API key
              </h2>
            </div>

            <Field
              label="Key name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Demo Cinema checkout"
              required
            />

            <fieldset className="flex flex-col gap-2">
              <legend className="text-[13px] font-medium text-ink">Allowed policies</legend>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {ALL_POLICIES.map((p) => (
                  <label
                    key={p.id}
                    className="flex min-h-[38px] cursor-pointer items-center gap-2 rounded-[8px] border border-line/12 px-3 text-[13px]"
                  >
                    <input
                      type="checkbox"
                      checked={selectedPolicies.includes(p.id)}
                      onChange={() => togglePolicy(p.id)}
                    />
                    <span className="truncate font-mono text-[11.5px]">{p.id}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={closeDialog}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={selectedPolicies.length === 0}>
                Create key
              </Button>
            </div>
          </form>
        )}
      </dialog>

      <Toast message={toastMsg} onDismiss={() => setToastMsg(null)} />
    </VerifierNav>
  );
}
