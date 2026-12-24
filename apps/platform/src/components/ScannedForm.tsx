"use client";

import { maskNumbers, type ScannedField, type ScannedPaper } from "@proofpass/attest/browser";
import { useState } from "react";
import { LOCKER_CODE_TEXT } from "@/lib/wallet/documents";
import { Banner, Button, Field, Pill } from "./ui";

/** The holder checks what was read from a picture. The result is a card, never a credential (DV-75). */
export function ScannedForm({
  paper,
  hasCode,
  saving,
  onSave,
  onDiscard,
}: {
  paper: ScannedPaper;
  hasCode: boolean;
  saving: boolean;
  onSave: (fields: ScannedField[]) => void;
  onDiscard: () => void;
}) {
  const [fields, setFields] = useState(paper.fields);
  return (
    <div className="mt-5 flex flex-col gap-4">
      <div>
        <Pill size="sm">Scanned image, not verified</Pill>
        <h2 className="mt-2 font-display text-[22px] font-semibold leading-[28px] text-ink">
          {paper.type}
        </h2>
        <p className="mt-1 text-[13.5px] leading-[19px] text-muted">
          We read this from your picture on this device. Check each field and correct it. Fields we
          could not read clearly are empty.
        </p>
      </div>
      {fields.map(({ label, value }, index) => (
        <Field
          key={label}
          label={label}
          value={value}
          maxLength={120}
          autoComplete="off"
          disabled={saving}
          onChange={(e) => {
            const next = maskNumbers(e.target.value);
            setFields((all) => all.map((f, i) => (i === index ? { label, value: next } : f)));
          }}
        />
      ))}
      <Banner tone="info" animate={false}>
        This card is a note for you. It has no digital signature, so it can&apos;t answer a request and
        no verifier sees it. The picture is not saved and nothing is sent. To get a verified credential,
        save the card and choose &quot;Verify with the original PDF&quot; on it.
      </Banner>
      {hasCode && (
        <p className="text-[13px] leading-[19px] text-muted">{LOCKER_CODE_TEXT}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          loading={saving}
          disabled={fields.every((f) => !f.value.trim())}
          onClick={() => onSave(fields)}
        >
          Save unverified card
        </Button>
        <Button variant="secondary" disabled={saving} onClick={onDiscard}>
          Discard
        </Button>
      </div>
    </div>
  );
}
