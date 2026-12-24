# Document fixes, round 3

Continue from `DOC_FIX_PROMPT.md` and `DOC_FIX_PROMPT_2.md`. Their rules still apply unless changed here. The class 12 marksheets now verify. Four things are left, in this order:

- **A.** Certificates for the remaining CAs
- **B.** Any genuine PDF signed by DigiLocker is accepted, with proper support for driving licences and degrees
- **C.** A PDF forwarded on WhatsApp still works
- **D.** A JPEG or PNG gives a useful result

**Deadlines:** A to C deployed by 25 Dec 02:00 IST if stable, otherwise by 11:00. D by 13:00, or switched off. No new features after 14:00. Code freeze 18:00.
**Out of scope:** extension, contract, design system, existing policy hashes. Commit after each part. Do not use subagents.

**Before editing**, report in at most 8 lines: what round 2 finished, whether part D (images) of round 2 was built and deployed, the exact message a marksheet JPEG gives now, and which rule or code produces it.

---

## Part A: CA certificates

I ran `docs/tools/get-ca-certs.mjs`. It downloaded files to `private-samples/cca/` and checked each chain. Its output is in my message.

1. **Compare the SHA-256 of `CCA India 2022` with the root already pinned in the repo.** If they differ, stop and tell me. Do not replace the pinned root with a downloaded one.
2. Import every line marked `OK` through the existing `build-cca-store` script. That script must check each chain again; do not rely on my output. Skip `NOT TRUSTED` and `NOT A CA`.
3. CA certificates are public. Copy the accepted ones to the tracked source folder that the build script reads. `private-samples/` itself stays ignored.
4. What to expect:

| CA | Signs documents through | Note |
|---|---|---|
| e-Mudhra | Sub CA for Class 2 and Class 3 Document Signer 2022 | also Class 3 Organisation 2022 |
| RajComp | sub-CA for Document Signer 2022 | |
| CSC | Sub CA for Class 2 and Class 3 Document Signer 2022 | may need a manual download |
| PantaSign | Sub CA for DSC 2022 | may need a manual download |
| Speed Sign | DSC Sub CA 2022 | |
| C-DAC, Protean | their published policies limit them to **eSign**, a one-time signature by a person | import, but there is probably no document-signer sub-CA to find. Do not spend time looking |
| CDSL | its repository lists only eSign and timestamp sub-CAs | same as above |

5. A person's eSign or personal certificate still never makes a document genuine, even when its chain is valid.
6. Missing certificates must not block parts B to D. When a chain stops at an unknown issuer, log only the issuer CN and its download address, never document content, so that we can add it later.

## Part B: Every PDF signed by DigiLocker

### B1. Who counts as DigiLocker
These two names come from real files that we checked. Mark them `confirmed: true`:
- `DIGITAL INDIA CORPORATION` (issuer ProDigiSign Sub CA DSC 2022)
- `NATIONAL E-GOVERNANCE DIVISION` (issuer SafeScrypt sub-CA for Document Signer 2022)

A document has the **DigiLocker** source only when **all** of these are true:
1. the signature is intact and covers the whole file
2. the chain ends at the pinned root, valid at the signing time
3. the document-signer policy OID is present
4. the organisation name matches one of the two **exactly**
5. the signed text mentions DigiLocker (the notes at the bottom of its documents do)

Points 1 to 4 without 5: "Signed by <organisation>", the existing generic level.
The word "DigiLocker" in the text without the signature proves nothing. Filenames prove nothing.
Departments also sign their own DigiLocker documents. A 2023 licence shows the Ministry of Road Transport and Highways as signer. We have not seen that certificate, so add likely exact legal names with `confirmed: false`, as in round 2.

### B2. Never refuse a genuine DigiLocker document
Order: signature, signer, then document type, then fields.

| What we can read | Result |
|---|---|
| Known type, required fields read | Its normal credential |
| Known type, some fields unclear | "Signed document" credential with the clear fields. Say which field was missing |
| Unknown type | "Signed document" credential: title, holder name, authority and date, only when clearly read |
| Page is a picture without text | "Signed document" credential, type only: "Genuine DigiLocker document. We could not read its details." |

- No OCR to fill the last row.
- Never store the DigiLocker ID, APAAR or ABC ID, address, blood group, or a PAN, licence, registration, enrolment, certificate or Aadhaar number. If the title of a document contains a number or a name, store a neutral type name instead.
- The UI and the credential say "Signed by DigiLocker (NeGD)" or "(Digital India Corporation)". They must not say that the board, university or ministry signed.
- Check whether a verifier can already request a "Signed document" and show its type and signer. If not, add **one new** policy for it. Do not change existing policies.

### B3. Driving licence layout
From about ten public copies, 2020 to 2026. I have no licence of my own, so mark this profile `testedWithRealFile: false`. Invented data:

```
UNION OF INDIA
DRIVING LICENSE
Name : DEMO HOLDER ONE
Issuing Authority : RTO, DEMOPUR
Authorization to Drive : LMV,MCWG      Date of Issue : 19-06-2023
License No. : MH00 20230000001         Date of Expiry : 15-03-2045
DOB : 16-03-2005      Blood Group : O+
S/W/D : DEMO PARENT
Present Address : 1 DEMO ROAD, DEMOPUR,MH, 400000
Permanent : 1 DEMO ROAD, DEMOPUR
Address   MH, 400000
Digitally signed by ... Date: 19-06-2023 10:00:00 IST
Note:
1. This Driving License Certificate data is accessed using DigiLocker.
2. This certificate is generated by DigiLocker (...) directly from concerned department database.
3. This digitally signed document is valid as per IT Act.
```

Differences that the parser must handle:

| Item | Seen |
|---|---|
| Spelling | `License` on the page. Accept `Licence` too |
| Expiry label | `Date of Expiry` or `Valid upto` |
| Dates | `19-06-2023` and `19/06/2023`, sometimes both in one document. **Always day first.** Never use `new Date(text)` |
| Classes | `LMV,MCWG`, `LMV ,MCWG`, `MCWG, LMV`, `MCWOG` |
| Authority | `RTO, X`, `DTO,X`, `RTA X`, `RLA X` |
| Licence number | with or without a space after the first four characters |
| Blood group | can be `NA` or missing |
| Two labels on one line | Split by **label**, not by line. Otherwise the value of `Authorization to Drive` swallows the issue date |
| Address | the label can break over two lines, and the present address can be missing |
| Notes | the wording changed over the years. Do not require an exact sentence |

- Type match: the title, plus at least three of `Issuing Authority`, `Authorization to Drive`, `License No.`, `DOB`, inside the signed content.
- Refuse to fill fields when dates do not make sense: birth before issue, issue before expiry.
- Issue exactly the claims that `driving-licence-check` needs, as in round 2. An expired licence must not pass, using today's date.

### B4. Degree layout
From about five public copies made by DigiLocker's National Academic Depository. University layouts differ, so expect partial results. Also `testedWithRealFile: false`. Invented data:

```
APAAR ID : <never read or store>
No. : CONV-00-0001       Enrollment/Registration No. : DEMO0001
DEMO STATE UNIVERSITY
Degree Certificate
This is to certify that  DEMO HOLDER ONE
has been awarded the degree of  BACHELOR OF TECHNOLOGY (CIVIL ENGINEERING)
for the Examination held in SEPTEMBER- 2023 with FIRST DIVISION and CGPA 8.63
Dated : 06/09/2023
Digitally signed ...
Note:
1. This is a digital certificate. The format of this certificate may differ from the document issued by the Institution/University.
2. This certificate is electronically generated by DigiLocker - National Academic Depository.
```

- The sentence in the middle is reconstructed; its exact wording is unknown. Search for the parts separately.
- Read: university, degree, month and year, and class or division or CGPA when present. The class can be missing. `First Class`, `First Division` and `Second Division` all occur, some with `with Distinction`.
- Keep a CGPA as printed. Never convert it to a percentage.
- A university may upload its own design, sometimes as a picture. Then B2 applies.

Build synthetic PDFs for both layouts with the existing test PKI: two columns, one variant per row of the B3 table, and one long name that wraps. Test evidence stays marked as test evidence and must be refused in production.

## Part C: PDF forwarded on WhatsApp

WhatsApp sends a PDF attached as a **document** without compressing it, so its signature should survive. What usually breaks one is a phone app that saves or compresses the PDF again, or sending it as a photo. The platform must not add problems of its own:

1. Recognise a PDF by its content (`%PDF-` within the first 1,024 bytes), not by name or MIME type. Accept names such as `DOC-20261224-WA0003.pdf`, `12th (1).pdf`, `12th.pdf.pdf`, no extension, and the types `application/octet-stream` and empty. Check the file picker's `accept` value and drag and drop on a phone too.
2. Hash and verify the **exact uploaded bytes**. Search the upload path, wallet, API route and bridge for anything that parses and saves the PDF again, converts it to text or trims it.
3. Reasons the user must see, separately:
   - changed after signing → "This copy was changed or saved again after signing. Download it again from DigiLocker."
   - no signature → "This copy has no signature. It may be a print, scan or compressed copy."
4. Do not try to repair a changed file, and do not relax the digest check.

**Forwarded files raise one risk: anyone who has your PDF can upload it.** A valid signature proves that the document is genuine, not that it belongs to the uploader. So:
- Before saving, show the name read from the document and ask: "Is this your document?" Issue nothing on "No".
- If the wallet already holds a verified name from the same user, compare on the device, ignoring case and word order. On a mismatch, warn clearly and record the credential as "name not matched". Do not start storing a name just for this.
- Keep the D-28 wording on the wallet card and the verifier result: the document is authentic, and the holder is not confirmed.

## Part D: JPEG and PNG

**Rule, unchanged: a picture alone is never shown as verified.** It has no signature, and OCR text can be edited in the browser. This includes pictures of genuine marksheets.

1. Finish round 2, part D if it is incomplete, and fix why my marksheet JPEG fails. Test: JPEG from a phone with EXIF rotation, a WhatsApp photo, a screenshot, PNG, and a file over 4,000 px. Accept WebP. For HEIC, say "Save it as JPEG and try again."
2. The outcome is a card **"Scanned image, not verified"** with the readable fields, not an error page.
3. Add the way to a verified result. Main button on that card: **"Verify with the original PDF"**.
   - It opens the file picker for the signed PDF and runs the normal PDF flow.
   - If the PDF passes and its type, name and year match the card, save the verified credential and remove the picture card.
   - If they differ, keep both and say: "This PDF does not match the picture."
   - The credential is built only from the PDF. No OCR value may enter it.
   - Short help text: "DigiLocker → Issued Documents → open the document → Download PDF".
4. The QR code on a DigiLocker print is meant for the DigiLocker app. We found no public way to check it ourselves. Show "This code can be checked in the DigiLocker app". Do not open it, and do not count it as proof.

---

## Tests

| Test | Expected |
|---|---|
| Both real marksheets, all earlier tests | still pass |
| A lookalike CA with the same name but another key | refused |
| Signed by `Digital India Corporation Pvt Ltd` | not DigiLocker |
| Unsigned PDF with all the DigiLocker notes | no signature |
| Genuine DigiLocker signature, unknown title | "Signed document" credential |
| Same, page is a picture | type only, no invented fields |
| Each licence variant in B3 | correct fields, `driving-licence-check` passes |
| Licence with birth date `03-04-2005` | 3 April, not 4 March |
| Expired licence | check fails |
| Degree with class, with CGPA, with neither | reads what is there |
| Enrolment number, APAAR ID, address | in no credential, log or database row |
| Same bytes under each filename and type from C1 | same result as the original |
| PDF saved again by another library | "changed or saved again" |
| Marksheet JPEG | unverified card; cannot answer any verifier request |
| JPEG card, then the matching PDF | verified credential, picture card removed |
| JPEG card, then someone else's PDF | both kept, mismatch message |

Run typecheck, lint, unit, integration and E2E tests. Do not delete, skip or loosen a test. Deploy the bridge first, then the platform, as in round 2.

## Report (at most 25 lines)
1. State of round 2 part D, and why the JPEG failed
2. CA table: imported, missing, root fingerprint matches yes or no
3. Result for each real file in `private-samples/`, before and after
4. Types proven with a real file, and types tested only with synthetic files
5. Tests, live URLs, commit, how to go back
6. What you need from me, as commands I can paste
