"use client";

import Link from "next/link";
import type { DocumentKind } from "@/lib/wallet/documents";
import { Details } from "./ui";

/** Fixed texts of SPEC §9.26 item 3 and §9.27. */
const TEXT: Record<DocumentKind, { consent: string; sent: string; stored: string }> = {
  AADHAAR: {
    consent:
      'ProofPass will check the digital signature and read your name, gender, state and birth date. The birth date is turned into "over 18" and "over 21" and dropped. The address, photo, reference number and QR code are not kept. Only use your own document.',
    sent: "The document stays on this device. Only the digits of the QR code are sent.",
    stored:
      "Your name, gender, state and age facts are stored only in your encrypted wallet. A verifier sees only what you approve.",
  },
  MARKSHEET: {
    consent:
      "ProofPass will check the PDF's digital signature and read your name, board, exam, year, result and percentage. The file and your subject marks are not kept. Only use your own document.",
    sent: "The PDF is sent to the Document Bridge, because the signature covers the whole file.",
    stored:
      "Your name, board, exam, year, result and percentage are stored only in your encrypted wallet. A verifier sees only what you approve.",
  },
};

/** What is read, kept and discarded; nothing is sent before the box is checked. */
export function DocumentConsent({
  kind,
  agreed,
  disabled,
  onChange,
}: {
  kind: DocumentKind;
  agreed: boolean;
  disabled: boolean;
  onChange: (agreed: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <label className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-line/14 bg-card p-4">
        <input
          type="checkbox"
          checked={agreed}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 shrink-0"
        />
        <span className="text-[14px] leading-[20px] text-ink">
          {TEXT[kind].consent}
        </span>
      </label>
      <Details summary="What happens to my data">
        <ul className="flex list-disc flex-col gap-1.5 pl-4">
          <li>{TEXT[kind].sent}</li>
          <li>
            The Document Bridge reads this in memory for one request and discards it when it has
            answered.
          </li>
          <li>
            It keeps a status entry with an id, the type, the state and dates. It holds no personal
            data.
          </li>
          <li>{TEXT[kind].stored}</li>
        </ul>
      </Details>
      <Link
        href="/wallet"
        className="inline-flex min-h-[44px] w-fit items-center text-[14px] font-semibold text-accent underline underline-offset-2"
      >
        Use another credential instead
      </Link>
    </div>
  );
}
