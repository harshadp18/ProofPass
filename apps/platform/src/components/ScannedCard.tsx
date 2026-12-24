"use client";

import { useRef, useState } from "react";
import { formatShortDate } from "@/lib/types";
import type { ScannedCard as Scan } from "@/lib/wallet/vault";
import { Button, ConfirmDialog, Pill } from "./ui";

/** A card from a picture, in the style of the credential cards but without their colour (DV-75). */
export function ScannedCard({
  scan,
  onOriginal,
  onRemove,
}: {
  scan: Scan;
  /** The signed PDF of this document. It is checked like any other PDF (DV-79). */
  onOriginal: (file: File) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  return (
    <div className="relative overflow-hidden rounded-[12px] border border-line/12 bg-card p-5 shadow-[0_2px_10px_rgb(26_26_26/0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-[13.5px] font-medium leading-[18px] text-ink">From your picture</p>
        <Pill size="sm">Scanned image, not verified</Pill>
      </div>
      <h3 className="mt-1.5 font-display text-[22px] font-semibold leading-[26px] tracking-[-0.015em] text-ink">
        {scan.type}
      </h3>
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line/10 pt-3.5">
        {[...scan.fields, { label: "Added", value: formatShortDate(scan.addedAt) }].map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
              {f.label}
            </dt>
            <dd className="mt-0.5 font-mono text-[12px] font-medium text-ink [overflow-wrap:anywhere]">
              {f.value}
            </dd>
          </div>
        ))}
      </dl>
      <input
        ref={input}
        type="file"
        aria-label={`Original PDF of ${scan.type}`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onOriginal(file);
        }}
        className="sr-only"
      />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => input.current?.click()}>
          Verify with the original PDF
        </Button>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Remove
        </Button>
      </div>
      <p className="mt-2 text-[13px] leading-[19px] text-muted">
        DigiLocker → Issued Documents → open the document → Download PDF
      </p>
      <ConfirmDialog
        open={open}
        eyebrow="Not verified"
        title="Remove this card?"
        description="The fields that were read from your picture are deleted from this device."
        confirmLabel="Remove this card"
        cancelLabel="Close"
        onConfirm={() => {
          setOpen(false);
          onRemove();
        }}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}
