"use client";

import Link from "next/link";
import type { Chosen } from "@/lib/wallet/documents";
import { Banner, Details } from "./ui";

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
  MARKSHEET_PDF: {
    consent:
      "ProofPass will check the PDF's digital signature and read who signed it, your name, board, exam, year, result and percentage. The file and your subject marks are not kept. Only use your own document.",
    sent: PDF_SENT,
    stored: `Your name, board, exam, year, result and percentage are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
  SIGNED_QR: {
    consent:
      "ProofPass will check the digital signature of the QR code and read your name, board, exam, year, result and percentage from it. The QR code is not kept. Only use your own document.",
    sent: "The picture stays on this device. Only the text of the QR code is sent.",
    stored: `Your name, board, exam, year, result and percentage are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
  DEGREE_PDF: {
    consent:
      "ProofPass will check the PDF's digital signature and read who signed it, your name, university, degree, year and result. The file and its numbers are not kept. Only use your own document.",
    sent: PDF_SENT,
    stored: `Your name, university, degree, year and result are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
  LICENCE_PDF: {
    consent:
      'ProofPass will check the PDF\'s digital signature and read who signed it, your name, birth date, and the status and end date of the licence. The birth date is turned into "over 18" and "over 21" and dropped. The licence number, address, blood group and file are not kept. Only use your own document.',
    sent: PDF_SENT,
    stored: `Your name, age facts, and the status and end date of the licence are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
  LISTED_PDF: {
    consent:
      "ProofPass will check the PDF's digital signature and find out who signed it and which kind of document it is. The credential holds the kind, the signer and, for some signers, the date and your name. Nothing else that the document says is kept, and the file is not kept. Only use your own document.",
    sent: PDF_SENT,
    stored: `The kind of the document and its signer are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
  /** The text could not be recognised here, so this names all that the bridge may read. */
  OTHER_PDF: {
    consent:
      "ProofPass will check the PDF's digital signature and find out who signed it and which document it is. From a marksheet or degree it reads your name, board or university, exam, year and result; from a driving licence your name, birth date (kept only as \"over 18\" and \"over 21\"), status and end date. From any other document it keeps the signer, the date, the kind and, if they are clear, your name and the authority. The file, numbers and address are not kept. Only use your own document.",
    sent: PDF_SENT,
    stored: `The facts named above are stored only in your encrypted wallet. ${ONLY_APPROVED}`,
  },
} as const;

const PDF_TEXT = {
  AADHAAR: "OTHER_PDF",
  MARKSHEET: "MARKSHEET_PDF",
  DEGREE: "DEGREE_PDF",
  LICENCE: "LICENCE_PDF",
  LISTED: "LISTED_PDF",
  UNKNOWN: "OTHER_PDF",
} as const;
const textOf = (chosen: Chosen) =>
  TEXT[chosen.send === "PDF" ? PDF_TEXT[chosen.paper.kind] : chosen.send];

/** Papers whose kind alone says something private about a person. */
const SENSITIVE =
  /^(?:Caste|Income|Disability|Vaccination|Death|Birth|Marriage) certificate$|^Ration card$/;

/** What is read, kept and discarded; nothing is sent before the box is checked. */
export function DocumentConsent({
  chosen,
  agreed,
  disabled,
  onChange,
}: {
  chosen: Chosen;
  agreed: boolean;
  disabled: boolean;
  onChange: (agreed: boolean) => void;
}) {
  const text = textOf(chosen);
  const sensitive = chosen.send === "PDF" && SENSITIVE.test(chosen.paper.type) && chosen.paper.type;
  return (
    <div className="flex flex-col gap-3">
      {sensitive && (
        <Banner tone="warn" title="This is a sensitive document">
          {sensitive}: the credential would show that you hold one, but not what it says. Add it only
          if you need it.
        </Banner>
      )}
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
          {chosen.send === "PDF" && (
            <li>
              If a detail is missing or unclear, the credential holds only who signed the document,
              its kind and, if they are clear, your name, the authority and the date of the document.
            </li>
          )}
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
