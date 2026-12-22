"use client";

import {
  IssuerPreviewResponse,
  RegisterIssuerRequest,
  RegisterIssuerResponse,
} from "@proofpass/core/api/platform";
import type { IssuerKind } from "@proofpass/core/vct";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AdminNav } from "@/components/AdminNav";
import { Banner, Button, Card, Field } from "@/components/ui";
import { CheckIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { apiFetch, messageOf } from "@/lib/api-client";

export default function RegisterIssuerWizardPage() {
  const router = useRouter();
  const client = useQueryClient();

  const [origin, setOrigin] = useState("");
  const [selectedKid, setSelectedKid] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<IssuerKind>("COLLEGE");
  const [controller, setController] = useState("");

  const preview = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/admin/issuers/preview", {
        method: "POST",
        body: { origin: origin.trim() },
        schema: IssuerPreviewResponse,
      }),
    onSuccess: ({ issuerName, keys }) => {
      setSelectedKid(keys[0]?.kid ?? "");
      if (issuerName) setName(issuerName);
    },
  });
  const register = useMutation({
    mutationFn: (body: RegisterIssuerRequest) =>
      apiFetch("/api/v1/admin/issuers", { method: "POST", body, schema: RegisterIssuerResponse }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["admin"] }),
  });
  const fetched = preview.isSuccess;
  const keys = preview.data?.keys ?? [];
  const doneTx = register.data?.registerTx;
  const request = RegisterIssuerRequest.safeParse({
    name: name.trim(),
    origin: origin.trim(),
    kind,
    controllerAddress: controller.trim(),
    initialKid: selectedKid,
  });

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
                placeholder="https://"
                onChange={(e) => {
                  setOrigin(e.target.value);
                  preview.reset();
                }}
                helper="Enter the origin only, for example https://college.example"
                className="font-mono text-[13px]"
                rightSlot={
                  <Button variant="secondary" loading={preview.isPending} onClick={() => preview.mutate()}>
                    Fetch metadata
                  </Button>
                }
              />
              {fetched && (
                <p className="flex items-center gap-1.5 text-[13px] font-medium text-ok">
                  <CheckIcon size={14} />
                  <span>Metadata found · {keys.length} {keys.length === 1 ? "key" : "keys"}</span>
                </p>
              )}
              {preview.error && <Banner tone="bad">{messageOf(preview.error)}</Banner>}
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
                {keys.length === 0 && (
                  <p className="text-[13px] text-muted">Fetch the metadata to see the keys.</p>
                )}
                {keys.map((key) => {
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
                        <p className="break-all font-mono text-[13px] font-semibold text-ink">{key.kid}</p>
                        <p className="mt-0.5 break-all font-mono text-[11px] text-muted">
                          {key.thumbprintBytes32}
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
                      { value: "BRIDGE", label: "Document Bridge" },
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
                    loading={register.isPending}
                    disabled={!request.success || !fetched}
                    onClick={() => request.success && register.mutate(request.data)}
                  >
                    Register on Base Sepolia
                  </Button>
                  {register.isPending && (
                    <span className="inline-flex items-center gap-2 text-[13px] text-muted">
                      <span className="h-2 w-2 rounded-full bg-accent pulse-dot" />
                      <span>Waiting for confirmation</span>
                    </span>
                  )}
                </div>
              )}
              {register.error && <Banner tone="bad">{messageOf(register.error)}</Banner>}
            </div>
          </section>
        </Card>
      </div>
    </AdminNav>
  );
}
