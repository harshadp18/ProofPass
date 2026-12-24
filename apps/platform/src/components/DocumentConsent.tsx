"use client";

import Link from "next/link";
import type { Chosen, DocumentKind } from "@/lib/wallet/documents";
import { Details } from "./ui";

const PDF_SENT = "The PDF is sent to the Document Bridge, because the signature covers the whole file.";
const ONLY_APPROVED = "A verifier sees only what you approve.";

/** Fixed texts of SPEC §9.26 item 3, §9.27 and DV-65: what is sent, read and kept. */
const TEXT = {
  AADHAAR_QR: {
    consent:
      'ProofPass will check the digital signature and read your name, gender, state and birth date. The birth date is turned into "over 18" and "over 21" and dropped. The address, photo, reference number and QR code are not kept. Only use your own document.',
    sent: "The document stays on this device. Only the digits of the QR code are sent.",
    stored: `Your name, gender, state and age facts are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
  AADHAAR_PDF: {
    consent:
      'This PDF has no Aadhaar Secure QR code, so ProofPass will check the PDF\'s own digital signature and read your name, gender, state and birth date. The birth date is turned into "over 18" and "over 21" and dropped. The file, the Aadhaar number, the address and the photo are not kept. Only use your own document.',
    sent: PDF_SENT,
    stored: `Your name, gender, state and age facts are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
  MARKSHEET_PDF: {
    consent:
      "ProofPass will check the PDF's digital signature and read your name, board, exam, year, result and percentage. The file and your subject marks are not kept. Only use your own document.",
    sent: PDF_SENT,
    stored: `Your name, board, exam, year, result and percentage are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
  SIGNED_QR: {
    consent:
      "ProofPass will check the digital signature of the QR code and read your name, board, exam, year, result and percentage from it. The QR code is not kept. Only use your own document.",
    sent: "The picture stays on this device. Only the text of the QR code is sent.",
    stored: `Your name, board, exam, year, result and percentage are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
  OTHER_PDF: {
    consent:
      "ProofPass will check the PDF's digital signature and find out which document it is. From a degree it reads your name, university, degree, year and result. From a driving licence it reads your name, age facts, status and last valid day. From any other document it keeps only the type. The file, numbers, address and birth date are not kept. Only use your own document.",
    sent: PDF_SENT,
    stored: `The facts named above are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
} as const;

const textOf = (kind: DocumentKind, send: Chosen["send"]) =>
  TEXT[send === "PDF" ? (`${kind}_PDF` as const) : send];

/** What is read, kept and discarded; nothing is sent before the box is checked. */
export function DocumentConsent({
  kind,
  send,
  agreed,
  disabled,
  onChange,
}: {
  kind: DocumentKind;
  send: Chosen["send"];
  agreed: boolean;
  disabled: boolean;
  onChange: (agreed: boolean) => void;
}) {
  const text = textOf(kind, send);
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
          {text.consent}
        </span>
      </label>
      <Details summary="What happens to my data">
        <ul className="flex list-disc flex-col gap-1.5 pl-4">
          <li>{text.sent}</li>
          <li>
            The Document Bridge reads this in memory for one request and discards it when it has
            answered.
          </li>
          <li>
            It keeps a status entry with an id, the type, the state and dates. It holds no personal
            data.
          </li>
          <li>{text.stored}</li>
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
