# Document fixes, round 2

Continue from `docs/DOC_FIX_PROMPT.md`. All its rules still apply, except where section 2 below changes them. Fix three things, in this order:

1. A teammate's genuine class 12 marksheet PDF is still rejected, while mine passes.
2. Every PDF from DigiLocker "Issued Documents" should be identified. Driving licences must satisfy `driving-licence-check` again.
3. PNG and JPEG uploads should be read instead of rejected.

**Out of scope:** the extension, the contract, the design system, existing policy hashes.
**Deadlines:** parts A to C deployed by **24 Dec, 23:30 IST**. Part D deployed by **25 Dec, 12:00 IST**, or switched off. Code freeze 25 Dec, 18:00 IST.
Commit after each part. Do not use subagents.

---

## 1. Working with me

- **Do not guess the cause of bug 1.** I will paste the output of `docs/tools/diagnose-pdf.mjs` (a standalone script, no personal data) for my file and my teammate's file. If it is not in my message, ask for it first and work on part C while you wait.
- When you need something from me, send **one** message with exact PowerShell commands that I can paste, what I should see, and what to send back. Use absolute paths: `pnpm --filter` runs inside the package folder, so relative paths break.
- Never ask me to paste document text, a name, a seat number, marks, an Aadhaar number, a password or a key. If you need a layout, make `--layout` print labels only, with every value replaced by its shape (`Aaaa Aaaa`, `99.99`). Check that on a synthetic file before you ask me to run it.
- Before editing, read the current code and `git log` for `packages/attest`, the bridge and `/wallet/document`. Note in three lines what round 1 changed and what it left open.

## 2. Changes to the round 1 rules

| Round 1 rule | Now |
|---|---|
| Signer names only from certificates we have read | You may also add the **exact full legal names** of well-known public bodies (boards, universities, ministries, Digital India Corporation), marked `confirmed: false`. The certifying authority checks the legal name before it issues a certificate, so a wrong spelling only fails to match. Full match only, never "contains". Never add a private company this way |
| Driving licence and other ID documents carry only their type | Restore the fields that their credential type and policy already need (part C) |
| Images are refused with `UNSIGNED_IMAGE` | Images are read on the device and saved as an unverified card (part D) |
| "Never break" rule 4, no OCR result becomes a credential | **Unchanged.** The card in part D is not a credential |

---

## Part A: The teammate's marksheet

Compare the two diagnostic outputs line by line. The first line that differs is the lead.

| Output for the failing file | Cause | Fix |
|---|---|---|
| `adbe.x509.rsa_sha1` or `adbe.pkcs7.sha1` | Old signature format not read, or read wrongly | Round 1, B1. Read `/Cert` as one string or an array, in hex or in literal strings with escapes |
| `INTACT`, and a `MISSING CERTIFICATE` line | A sub-CA is not in our store | Part B |
| Chain complete in the file, but we answer `CHAIN_NOT_TRUSTED` | We ignore the embedded certificates, or the date check is wrong | Use embedded certificates as candidates. Judge dates at the signing time |
| Different `signer organisation` | The signer is not in `trust/signers.ts` | Add the exact name from the output |
| Same signer, chain passes, no marks | The parser missed this layout | Ask me for the masked `--layout` output, then extend the profile |
| `covers whole file: NO` | Extra data after the signature | Check whether it is only whitespace. Anything else stays refused |
| `BROKEN`, `DIGEST NOT FOUND` or `NO SIGNATURE` | The file was changed, for example by WhatsApp | Not a bug. Ask for a fresh download from Issued Documents and compare again |

Two more checks:
- Does the **deployed** bridge contain the round 1 fixes? Compare its commit with `main`.
- Does the same file give the same answer locally and on the live bridge? A difference points to files missing from the Vercel bundle.

Reproduce the failing case with a synthetic fixture (same format, same number of embedded certificates, same layout shape), see the test fail, then fix it.

**Done when** my teammate's file passes locally with the correct result and percentage, and mine still passes.

## Part B: Certificate store

1. I will put the licensed CA files from `cca.gov.in/display_cert2022.php` in `private-samples/cca/`. Import all of them, not only the nine that were missing: SafeScrypt, e-Mudhra, PantaSign, C-DAC, RajComp, CSC, CDSL, Protean, Speed Sign.
2. That page lists licensed CAs only. Signer certificates usually come from a **sub-CA** below them, so importing these files alone may not fix a file. Get sub-CAs from:
   - the certificates embedded in my sample PDFs (the board's files are reported to carry their full chain)
   - the `download it from` address in the diagnostic output
   - each CA's own repository, for example `crl.safescrypt.com` and `certificate.digital/digital-repository`
3. Look first for "SafeScrypt sub-CA for Document Signer 2022", then the document-signer sub-CAs of e-Mudhra, Capricorn, RajComp, PantaSign, C-DAC and Protean.
4. Accept a certificate only after its signature verifies up to a pinned CCA India root. Files may be DER or PEM.
5. If a download fails for you, give me the exact link and the target folder. Print a table: CA, found or missing, verified yes or no.

## Part C: Every DigiLocker PDF

**Order of checks for every PDF:** signature → chain → signer → document type → fields. Classify after the signature passes, whatever tab the user chose. If the tab was wrong, continue with the right type and say so in one line. Show the consent text of the **detected** type before anything is issued.

| Document | What to do |
|---|---|
| Class 10 and 12 marksheets | Existing types. Board name, year, result, percentage |
| Degree, convocation | Existing type. University, programme, year, class or CGPA |
| **Driving licence** | Regression. Find in `git log` what the type held when `driving-licence-check` last passed, and restore exactly those claims. The official DigiLocker FAQ says that MoRTH signs these PDFs. Leave out the licence number, address and blood group unless the policy needs them |
| Vehicle RC, PAN record, caste, domicile, income and others | "Signed document" type: holder name, document type, authority, issue and expiry date, when clearly read. Never a PAN, registration, certificate or Aadhaar number |
| **Aadhaar PDF** | See below |

- Caste, income and similar certificates: store the document **type** only, not the category or the amount. Warn the user before saving that this type is sensitive.
- Unknown type from a recognised signer: issue the "Signed document" credential, do not refuse.
- Organisation not in the list: level 2 stays, "Signed by <O>", no facts. Log only the organisation name and issuer CN, so that we can add it.
- Do not add claims to types that existing policies use, except to restore what the licence type had before. The policy hash test must still pass.

**Aadhaar PDF, from DigiLocker or UIDAI, on any tab**
1. Detect it in the browser. Do not upload it.
2. If it has a password, ask for it in the page and use it only in the browser. Never send, store or log it.
3. Draw the pages with `pdfjs` at high resolution and look for the QR code. If it is an Aadhaar Secure QR, continue with the existing Aadhaar QR flow and its consent text.
4. If there is no Secure QR, say: "This Aadhaar PDF has no signed QR code we can check. Download e-Aadhaar from the UIDAI website and try again."

## Part D: PNG and JPEG

**Step 1, QR.** Scan the whole picture, then overlapping tiles at two scales. Aadhaar Secure QR → existing verified flow. A ProofPass QR → existing flow. Never open a link found in a QR code.

**Step 2, OCR on the device.** When there is no signed QR, read the text, detect the document type and show the fields for the user to check and correct.

**What is saved: an unverified card, not a credential.** This is deliberate. OCR runs in the user's browser, so anyone can change the text before it reaches us. If the bridge signed it, ProofPass would put a genuine signature on a forged marksheet. Therefore:
- The card is stored **only in the encrypted wallet vault**. No request to the bridge, no signature, no status entry, nothing onchain.
- Kind `SCANNED_IMAGE`, label **"Scanned image, not verified"**, in the existing card style with the neutral badge. Do not use the verified colour or tick.
- It never appears in the list of credentials that can answer a request. It cannot reach a verifier or the extension. `packages/core`, evidence values and the extension stay unchanged.
- The card shows one action: "Get the verified version", which explains how to download the PDF from Issued Documents.
- Save the fields only, not the picture. Replace every 12-digit number and every PAN with dots before showing or saving. For an Aadhaar card without a readable QR, make no card; ask for a clearer photo of the QR.

**OCR setup, already tested in Chromium**
- `tesseract.js` 7.0.0 with `tesseract.js-core` 7.0.0 and `@tesseract.js-data/eng` (`4.0.0_best_int`, about 3 MB). Pin exact versions. English only.
- Copy to `apps/platform/public/ocr/`: `worker.min.js`, the three `*lstm.wasm.js` core files and `eng.traineddata.gz`.
- `createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr/core", langPath: "/ocr/lang", workerBlobURL: false, cacheMethod: "none" })`, with absolute URLs.
- **CSP trap:** the default blob worker fails under our CSP and then hangs without an error. With `workerBlobURL: false` the worker follows the CSP header of its **own file**. Keep the page CSP unchanged. In `proxy.ts`, send `/ocr/*` this header instead: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'`. Never add `unsafe-eval` or a CDN.
- Load it only when a user picks an image. Limit the picture to 2,000 px on the long side, stop after 30 seconds with a clear message, and always terminate the worker.
- Reuse the label profiles from the PDF parser. Leave unclear fields empty.

**Update the docs:** D-10 and the scope table say "no OCR". Change them to: "OCR only helps the user fill an unverified card on the device. It never supports a verification result." Correct any page or README text that says otherwise.

**Switch:** `NEXT_PUBLIC_IMAGE_SCAN_ENABLED`. If this part is not stable by 25 Dec 12:00, switch it off and show the round 1 message.

---

## Tests

| Test | Expected |
|---|---|
| Fixture that copies the teammate's failing case | passes with correct facts |
| My earlier file shape, and all round 1 tests | still pass |
| Licence PDF from a recognised signer | `driving-licence-check` passes |
| Licence PDF signed by another company | the policy cannot pass |
| Aadhaar PDF on the Marksheet tab | goes to the Aadhaar flow, no upload |
| Marksheet PDF on the Other Documents tab | detected as a marksheet |
| Marksheet PNG | unverified card; no network request contains its text |
| Scanned "class 12, pass" card, then a `class12-pass` request | wallet offers nothing to share |
| Aadhaar or PAN number in a picture | never shown or saved in full |
| `/wallet/document` with OCR running | 0 CSP reports, 0 requests to other hosts |

Then run typecheck, lint, all unit, integration and E2E tests. Do not delete, skip or loosen a test. Only tests that expect the old image refusal may change; list them.

## Deploy
Bridge first, then platform, from `main`. Note the current deployments first. After each deployment run the live smoke test, and go back if it fails and is not fixed in 20 minutes. Rebuild the extension only if its credential type list changed, which this plan avoids. Do not upload anyone's real document yourself; tell me which files to try.

## Report (at most 25 lines)
1. The cause of bug 1, shown by which diagnostic line
2. Result per sample file, before and after: code and level
3. CA table: found, missing, verified
4. Signer names added, confirmed or not
5. Document types that work with a real file, and those tested only with synthetic files
6. Tests, live URLs, commit, how to go back
7. What you need from me, as commands I can paste
