# Traceability (SPEC v5.0 §12.3)

Status: `not started`, `in progress`, `done`, `deferred`. A feature is `done` only when every listed test passes.

## Delta tasks (§13.3)

| Task | Status | Evidence |
|---|---|---|
| V-01 Workspace | done | frozen-lockfile install; all packages typecheck |
| V-02 Database | done | `\dn` in `proofpass_bridge` lists `issuer`; `CREATE TABLE` denied to `pp_issuer` and `pp_platform` |
| V-03 Types | done | TC-28 |
| V-04 Policies | done | TC-19, TC-27 (13 rows), TC-29 |
| V-05 SD-JWT | done | TC-06, TC-28, TC-30; v4.2 vectors byte-identical |
| V-06 API and receipt | done | TC-31, api.v5.test.ts; tag `schemas-v50` |
| V-07 Contract check | done | `packages/contracts/deployments.json`: `0xf9a4941d36F72ead76b6ab007D6379Eb756cD2F3` on Base Sepolia, block 75127138, source verified on Basescan |
| V-08 Schemas | done | schema compared with the §7 DDL (columns, constraints, indexes); migrate twice on `proofpass` and `proofpass_bridge`; TI-16, TP-27 |
| V-17 Shared server code | done | TI-01, TP-13, TI-23, TP-26, TP-30, TP-37 |
| V-22 Seeds | done | seed twice; 13 policies, system verifier; issuer rows come in Phase 3 |
| V-09 Kind gating | done | TI-27 |
| V-21 Housekeeping | done | TI-28, TP-18, TP-46 |
| V-18 Verification | done | TP-04 to TP-07, TP-09, TP-12, TP-14, TP-23, TP-31, TP-35, TP-38, TP-39; smoke test on Base Sepolia |
| V-16 T2 flag | done | T2 links hidden, T2 routes closed (DV-33); screenshots compared at both sizes |
| V-19 Receipts, extension API, redirect | done | TP-34, TP-40 to TP-44 |
| V-12 Consent and return | done | TE-20, TE-22, `tests/return-to.test.ts` |
| V-13 Extension | done | TX-01, 03, 05, 06, 10, 11, TE-22, TE-23 |
| V-14 Demo Cinema | done | TE-20 |
| V-15 Live site | done | Complete flow on the live unsobered.com, by the project owner in Chrome, 22 December |
| V-10 Bridge | done | TI-24 to TI-27, TI-29 |
| V-11 Add a document | done | TE-24 to TE-26 |
| V-20 Document checks | done | TA-01 to TA-04, TA-06 to TA-12, TA-14 to TA-17, TA-19, TA-20; TA-05 by the project owner with a real card. TA-13: the signature of a genuine DigiLocker file is accepted; its class 12 layout is tested with an invented page |

## Features

| Feature | Spec | Main files | Endpoints | Tests | Status | Limitation |
|---|---|---|---|---|---|---|
| F-01 | §9.1 | `platform/src/server/issuers.ts`, `verifiers.ts`, `app/admin/*` | §8.2.3 | TP-01, TP-28, TP-37, C-01, C-02 | done | TP-01, TP-28, TP-37 |
| F-02 | §9.2 | `issuer/scripts/generate-key.ts`, `issuer/src/server/keys.ts` | §8.1.6 | TI-09, TC-02 | done | TC-02, TI-09 |
| F-03 | §9.3 | `issuer/src/server/offers.ts`, `issue.ts`, `core/src/sdjwt/issue.ts`, `core/src/proof/pop.ts` | §8.1.2, §8.1.4 | TI-02 to TI-06, TC-03, TC-04, TC-21 | done | TI-02 to TI-06, TE-02. Paper is T2 |
| F-04 | §9.4 | `platform/src/lib/wallet/vault.ts`, `store.ts` | — | TE-01, TE-13, TE-14, TE-15, TC-25 | done | TE-01, TE-13, TE-14, TE-15 |
| F-05 | §9.5 | `platform/src/lib/wallet/offers.ts`, `app/wallet/offer` | §8.1.4, §8.2.2 | TE-02, TE-17 | done | TE-02, TE-17 |
| F-06 | §9.6 | `app/wallet/page.tsx`, `app/wallet/credentials/[id]` | — | TE-02 | done | TE-02 |
| F-07 | §9.7 | `platform/src/server/verifier-signup.ts`, `app/login`, `app/verify/signup`, `app/verify/domain`, `app/admin/signup`, issuer `app/signup` | §8.2.4 | TP-02, TP-47, TI-31, TE-37 to TE-41 | done | All listed tests pass (DV-63, DV-64) |
| F-08 | §9.8 | `core/src/policy/*`, `platform/src/server/policies.ts`, `PolicyPicker` | §8.2.4 | TC-19, TC-20, TP-03, TE-08 | done | TC-19, TC-20, TC-27, TC-29, TP-03, TE-08 pass |
| F-09 | §9.9 | `platform/src/server/requests.ts`, `app/verify/page.tsx`, `app/verify/requests/[id]` | §8.2.4 | TE-03, TP-17, TP-18 | done | TE-03, TP-17, TP-18; delivery to a wallet email: TE-33 (DV-52) |
| F-10 | §9.10 | `platform/src/lib/wallet/present.ts`, `app/wallet/r/[requestId]` | §8.2.5 | TE-03, TE-06 | done | TE-03, TE-06 |
| F-11 | §9.11 | `platform/src/server/verify-presentation.ts`, `core/src/sdjwt/verify.ts`, `ResultPanel` | §8.2.4, §8.2.5 | TC-05 to TC-16, TP-04 to TP-16, TP-19, TP-23 to TP-25, TP-31, TP-32, TP-38, TP-46, TE-04 | done | All listed tests pass |
| F-12 | §9.12 | `issuer/src/server/status-lists.ts`, `core/src/status/*` | §8.1.2, §8.1.6 | TC-17, TC-18, TC-23, TC-24, TI-07, TP-07, TE-05 | done | TE-05, TI-07, TP-07; no onchain anchor yet |
| F-13 | §9.13 | `platform/src/lib/wallet/links.ts`, `VerifierBadge` | §8.2.2 | TE-07 | done | TE-07 passes |
| F-14 | §9.14 | `platform/src/lib/wallet/receipts.ts`, `inbox.ts`, `app/wallet/activity` | — | TE-12, TE-21 | done | TE-12; Inbox for demo students: TE-32, TE-33 (DV-53) |
| F-15 | §9.15 | `app/verify/history`, `HistoryTable` | §8.2.4 | TP-33 | deferred | T2; UI on mocks |
| F-16 | §9.16 | `issuer/src/server/docs.ts`, `pdf.ts`, `issuer/src/app/d/[docId]`, `app/wallet/paper`, `Scanner` | §8.1.5 | TI-11, TI-12, TI-14, TE-09, TE-19 | deferred | T2; UI on mocks |
| F-17 | §9.17 | `ResultPanel` | §8.2.4 | TE-03, TE-24 | done | |
| F-18 | §9.18 | `app/manifest.ts`, `public/sw.js`, `InstallGuide` | — | TE-11 | deferred | T2 |
| F-19 | §9.19 | `issuer/src/server/keys.ts`, `issuer/src/app/keys` | §8.1.3 | TI-10, TP-10, C-05 to C-08, C-14 | deferred | T2; contract tests pass; no issuer `/keys` page in the repository |
| F-20 | §9.20 | `*/src/db/seed.ts`, `*/src/server/demo.ts` | §8.1.7, §8.2.3 | TI-15, TP-29 | done | TI-15, TP-29 |
| F-21 | §9.21 | `core/src/vct.ts`, `issuer/src/server/offers.ts` | §8.1.2 | TE-10 | deferred | T2; type and policy in core done |
| F-22 | §9.22 | `issuer/src/server/status-lists.ts`, `packages/chain/src/registry-write.ts` | — | TI-08, TP-22, C-09 | deferred | T2; contract and chain writer done (C-09) |
| F-23 | §9.23 | `core/src/vct.ts`, `core/src/policy/seeds.ts`, `issuer/src/server/kinds.ts`, `members.ts`, seeds | §8.1.2, §8.2.2, §8.2.3 | TC-03, TC-26, TC-27, TI-17, TI-18, TP-35, TP-36 | done | College and bridge. Corp and Club are T2 (TI-17) |
| F-24 | §9.24 | `issuer/src/server/inbox.ts`, `offers.ts`, `platform/src/lib/wallet/inbox.ts`, `app/wallet/activity`, issuer `app/issue` | §8.1.4, §8.1.8 | TI-19 to TI-22, TE-18 | deferred | T2. Demo students have a mailbox from the seed instead (DV-52): `inbox.test.ts`, TE-32 |
| F-25 | §9.25 | `platform/src/server/api-keys.ts`, `app/verify/api-keys`, `apps/partner/*` | §8.2.4 | TP-34, TE-20 | done | TP-34, TE-20 pass |
| F-26 | §9.26, §5.14.2 | `attest/src/aadhaar/*`, `issuer/src/server/attest.ts`, `app/wallet/document` | §8.1.9 | TA-01 to TA-08, TA-17, TA-19, TI-24 to TI-27, TI-29, TP-39, TE-24, TE-25 | done | All listed tests pass; TE-31 for the photo, the PDF and paste. A real card passed (TA-05, by hand) |
| F-27 | §9.27, §5.14.3 | `attest/src/marksheet/*`, `attest/src/documents/*`, `attest/src/trust/*`, `issuer/src/server/attest.ts` | §8.1.9 | TA-09 to TA-16, TA-20, TA-22 to TA-29, TA-31 to TA-35, TA-37 to TA-43, TI-26, TI-30, TI-32 to TI-35, TE-26, TE-28, TE-44, TE-45, TE-50 to TE-52 | in progress | All listed tests pass with invented documents (DV-65, DV-68 to DV-72). Open: TA-13, a genuine file of each kind, by hand |
| F-28 | §9.28, §5.15 | `core/src/receipt.ts`, `platform/src/server/receipts.ts`, `apps/partner/src/lib/proofpass.ts` | §8.2.4, §8.2.5, §8.2.7 | TC-31, TP-42, TP-44, TE-20 | done | TC-31, TP-42, TP-44, TE-20 pass |
| F-29 | §9.29 | `apps/extension/*`, `platform/src/server/extension.ts`, `core/src/ext/sites.ts` | §8.2.6 | TX-01 to TX-12, TP-40 to TP-43, TP-45, TE-22, TE-23 | done | TX-01 to TX-13, TP-40 to TP-43, TP-45, TE-22, TE-23, TE-35; V-15 by hand |
| F-30 | §9.27.1, §9.29.6 | `attest/src/signed-qr.ts`, `platform/src/lib/wallet/qr-plan.ts`, `platform/src/lib/wallet/ocr.ts`, `attest/src/documents/scan.ts` | §8.1.9 | TA-18, TA-36, TA-44, TE-42, TE-46 to TE-49, TE-53 to TE-56 | in progress | Signed QR codes work with the key of the demo board (DV-66). The second website (`sula`, TE-27) is not built |

## Security requirements (§11.1)

| ID | Requirement | Tests | Status | Note |
|---|---|---|---|---|
| S-01 | Only ES256 accepted for every JWT (credential, KB-JWT, PoP, status list); only `typ: dc+sd-jwt` for credentials. | TC-10 to TC-12, TC-21, TC-31 | done |  |
| S-02 | Issuer resolution only through registry + DB origin; outbound fetches only via safeFetch to registered origins. | TP-12, TP-13 | done | TP-12, TP-13 |
| S-03 | Onchain issuer active and key authorised on every verification. | TP-08 to TP-10 | done | TP-08, TP-09, TP-10 |
| S-04 | Holder binding: KB-JWT verified with `cnf.jwk`; `sd_hash` checked. | TC-13, TC-15 | done |  |
| S-05 | Nonce and audience bound; one final result per request via the `VERIFYING` lock and guarded finalisation. | TP-05, TP-06, TP-14, TP-24, TP-25 | done | All listed tests pass |
| S-06 | Status checked on every verification; stale or unavailable status never yields VERIFIED. | TC-24, TP-07, TP-23 | done | All listed tests pass |
| S-07 | Policy checked server-side at request creation and wallet-side before consent; security checks not configurable. | TP-03, TE-08 | done | TP-03, TE-08 pass |
| S-08 | No personal data onchain; no holder identifiers or mailbox values on the platform; IPs stored only as HMAC hashes; birth dates never leave the issuer (only `ageOver*` facts are issued). | TI-18, TP-20, TP-26 | done | TI-18, TP-20, TP-26. The platform knows the wallet email of five demo students (DV-52, PRIVACY) |
| S-09 | Secrets never logged; redacting logger. | TP-21, TI-25, logger unit test | done | TP-21, TI-25, logger tests in both `security.test.ts` files |
| S-10 | Offer and claim codes hashed; attempt limits and locks. | TI-04, TI-12 (T2) | done | TI-04; TI-12 is T2 |
| S-11 | Wallet vault encrypted; private keys usable only while unlocked; auto-lock; tampered vault data rejected. | TE-01, TE-13, TE-14 | done | TE-01, TE-13, TE-14 |
| S-12 | Service worker never caches API responses or credentials. | TE-11 (T2) | deferred | T2: there is no service worker |
| S-13 | CSRF: Origin checks; SameSite=Lax cookies; CORS exact origins only. | TI-13, TP-40, origin-check unit test | done | TI-13, TI-01, TP-40, TP-34 |
| S-14 | Rate limits per §4.5; body size limits; account lockout. | TP-19, TP-30, TI-26 | done | TP-19, TP-30, TI-26 |
| S-15 | Wallet accepts links only per §9.13 origin rules. | TE-07 | done | TE-07 passes |
| S-16 | Testnet-only private keys; separate secrets for deployer, platform admin, issuer controller, issuer key encryption, rate-limit HMAC, cron, bridge nonce HMAC, receipt signing. | Phase 8 secret scan, `env.ts` unit test | done | Secret scan of the repository before each commit; variables are checked by `env.ts` |
| S-17 | Mock mode impossible in production. | `env.ts` unit test | done | S-17 tests in both `security.test.ts` files |
| S-18 | Nonce-based CSP enforced (D-15). | TE-16 | done | TE-16; every route of the four apps with `scripts/check-csp.mts` |
| S-19 | Runtime database roles cannot run DDL or touch the other schema (D-17). | TI-16, TP-27 | done | TI-16, TP-27 |
| S-20 | Admin and demo actions audited; demo reset guarded (§9.20). | TI-15, TI-23, TP-28, TP-29, TP-37 | done | All listed tests pass |
| S-21 | Sessions: new token per login, 30-min idle and 12-h absolute expiry. | TP-30 | done | TP-30, in both apps |
| S-22 | Verifier API keys: hashed at rest, shown once, Bearer accepted only on the three request endpoints, revocable, never logged; Bearer + cookie together rejected. | TP-34 | done | TP-34 passes |
| S-23 | Mailbox: secret only in the vault; issuer stores its hash; linking requires a proof from a holder key the issuer issued to; DIRECT offers redeemable only with the member's mailbox secret and holder PoP. | TI-19, TI-20 (T2) | done | `inbox.test.ts`, `wallet-accounts.test.ts`, TE-32, TE-33. Linking by the holder is T2 (TI-19, TI-20) |
| S-24 | QR images (paper, request and Aadhaar) are decoded in the browser only; images are never uploaded or stored. | TE-19 (T2), TE-24 | done | TE-24, TE-31; TE-19 is T2 |
| S-25 | Bridge stores and logs no claim value, document content or document hash; `attested_credentials` has exactly the columns of §7.1. | TI-24, TI-25, TA-19 | done | TI-24, TI-25, TA-19 pass, for both documents |
| S-26 | Document signature is verified before any field is parsed; nothing is minted unless the verdict is `CRYPTO_VERIFIED`. | TA-02, TA-03, TA-10, TE-25 | done | TA-02, TA-03, TA-10, TE-25 pass |
| S-27 | PDF trust = pinned root **and** allow-listed signer; the signature covers the whole file. | TA-10, TA-12, TA-16 | done | TA-10, TA-12, TA-16 pass |
| S-28 | Test anchors load only with `DEMO_MODE=true`; `TEST` evidence is signed into the credential, shown everywhere, and rejected outside demo mode. | TA-08, TP-39, TE-24 | done | TC-30, TA-08, TP-39, TE-24 pass |
| S-29 | An issuer can only use the credential types of its kind (step 11b). | TP-38 | done | TC-30, TP-38 |
| S-30 | Attestation requires explicit consent, a fresh authenticated nonce and holder proof-of-possession. | TI-26 | done | TI-26 passes for both routes |
| S-31 | Extension: no secret in the bundle, `storage` permission only, named hosts only, no page-to-extension messaging. | TX-01, TX-02, TX-10 | done | TX-01, TX-02, TX-10; TX-14 for the committed bundle |
| S-32 | Extension flow bound by tab id, origin, path, `rid`, `state` and secret `nonce`; single finish; signed receipt checked; default deny. | TX-03 to TX-07, TX-12, TP-41 | done | TX-03 to TX-07, TX-12, TX-13, TP-41 |
| S-33 | Consent and badges never present the target site as a requester, partner or verifier. | TE-22 (asserts the consent and badge texts) | done | TE-22 passes |
| S-34 | Redirect return: `returnUrl` on the verified domain only, `state` bound to the browser, outcome fetched server-side and never read from the URL. | TP-44, TE-20 | done | TP-44, TE-20 pass |

## Test files that exist

| Tests | File |
|---|---|
| TC-01 | `packages/core/test/encoding.test.ts` |
| TC-02 | `packages/core/test/keys.test.ts` |
| TC-03, TC-04 | `packages/core/test/sdjwt.issue.test.ts` |
| TC-05 to TC-16 | `packages/core/test/sdjwt.verify.test.ts` |
| TC-17, TC-18, TC-23, TC-24 | `packages/core/test/status.test.ts` |
| TC-19, TC-20, TC-27 | `packages/core/test/policy.test.ts` |
| TC-21 | `packages/core/test/pop.test.ts` |
| TC-22 | `packages/core/test/sdjwt.interop.test.ts` |
| TC-25 | `packages/core/test/passphrase.test.ts` |
| TC-26 | `packages/core/test/vct.test.ts` |
| TC-28, TC-29, TC-30 | `packages/core/test/bridge.test.ts` |
| TC-31 | `packages/core/test/receipt.test.ts` |
| API schemas; catalogues compared with SPEC | `packages/core/test/api.schemas.test.ts, api.v5.test.ts` |
| C-01 to C-16 | `packages/contracts/test/IssuerRegistry.ts` |
| Chain client | `packages/contracts/test/chain-client.ts, packages/chain/test` |
| Verdict table (§5.14.1) | `packages/attest/test/verdict.test.ts` |
| Wallet email secret | `packages/core/test/mailbox.test.ts` |
| Verdict table, Aadhaar, marksheet (TA) | `packages/attest/test` |
| TA-18; TA-22 to TA-26 (documents of a locker) | `packages/attest/test/signed-qr.test.ts`, `documents.test.ts` |
| TA-27 (signature formats), TA-28 (chains), TA-29 (signers) | `packages/attest/test/formats.test.ts` |
| TA-33 (NeGD, expired certificates), TA-34 (licence), TA-35 (kind of a file in the wallet) | `packages/attest/test/signers.test.ts` |
| TA-36 (fields of a picture, identity numbers as dots), TA-44 (headings that were read wrong) | `packages/attest/test/scan.test.ts` |
| TA-37 (authorities of the store, lookalike authority, certificate of a person, missing authority) | `packages/attest/test/authorities.test.ts` |
| TA-38 (source DigiLocker), TA-39 (licence), TA-40 (degree) | `packages/attest/test/digilocker.test.ts` |
| TA-41 (content of a PDF), TA-42 (saved again), TA-43 (name on the document) | `packages/attest/test/forwarded.test.ts` |
| TI-35 (same bytes under other names and types) | `apps/issuer/test/integration/attest.test.ts` |
| TI-36 (encrypted wallets: routes, limits, races, switch) | `apps/platform/test/integration/holder-vaults.test.ts` |
| TC-32 (one form of a username, vault schemas) | `packages/core/test/vault.test.ts` |
| TI-37 (keys, format, 5,000 random merges) | `apps/platform/test/integration/vault-core.test.ts` |
| TE-58 (several accounts in one browser, move of an old wallet) | `apps/platform/test/e2e/wallet-accounts.spec.ts` |
| TE-59 (two devices; needs `E2E_WALLET_SYNC=true`) | `apps/platform/test/e2e/wallet-sync.spec.ts` |
| TE-61 (a page reload, and everything that still locks) | `apps/platform/test/e2e/wallet-reload.spec.ts` |
| TE-60 (the screens of a synced wallet; needs `E2E_WALLET_SYNC=true`) | `apps/platform/test/e2e/wallet-screens.spec.ts` |
| Names compared in the wallet | `tests/names.test.ts` |
| TE-50 (request for a signed document), TE-51 (forwarded files, saved again), TE-52 (another name) | `apps/platform/test/e2e/documents.spec.ts` |
| TE-46 (picture becomes an unverified card, nothing sent), TE-47 (it answers no request), TE-48 (identity numbers), TE-49 (policy of `/ocr`), TE-53 (turned, tilted, large and forwarded photos), TE-54 (unknown page, HEIC, unsigned code), TE-55 (PDF of someone else), TE-56 (original PDF replaces the card) | `apps/platform/test/e2e/scan.spec.ts` |
| Page in a photo, PDF of a card | `tests/page-shape.test.ts`, `tests/scan-match.test.ts` |
| TA-31, TA-32 (layouts of a State Board) | `packages/attest/test/layouts.test.ts` |
| TX-01 to TX-14 | `apps/extension/test/flow.test.ts`, `page.test.ts` |
| TI | `apps/issuer/test/integration`; TI-30 (other documents) and TI-32, TI-33 (signed documents, expired certificates) and TI-34 (no number, address or parent is kept) in `attest.test.ts`, TI-31 (sign-up) in `auth.test.ts`; TI-05, 09, 15, 23 in `security.test.ts`, wallet inbox in `inbox.test.ts` |
| TP | `apps/platform/test/integration`; TP-02 and TP-47 in `signup.test.ts`; TP-08, 10, 15, 16, 18, 19, 21, 24 to 26, 28 to 30, 37, 45, 46 in `security.test.ts`, wallet accounts in `wallet-accounts.test.ts` |
| TE-01, 06, 12, 15, 17 | `apps/platform/test/e2e/wallet-life.spec.ts` |
| TE-02 to TE-05 | `m1.spec.ts` |
| TE-07, 08, 13, 14 | `wallet-security.spec.ts` |
| TE-16 | `csp.spec.ts` |
| TE-20 | `partner.spec.ts` |
| TE-22, 23, 35 (strict mode) | `extension.spec.ts` |
| TE-24 to 26, 28 (other documents), 31 (photo, PDF, paste), 42 (picture of a marksheet), 44 (formats, unknown signer, code of a refusal), 45 (kind of a PDF, Aadhaar PDF stays here) | `documents.spec.ts` |
| TE-32, TE-33 (delivery, leaving) | `delivery.spec.ts` |
| TE-34, TE-36, TE-57 (brand links, signing out, switching account, empty login forms that obey Backspace) | `navigation.spec.ts` |
| TE-37 to TE-39 (login page, tabs, session of the issuer), TE-43 ("Open Wallet") | `portals.spec.ts` |
| TE-40, TE-41 (sign-up of an organisation and of admins) | `signup.spec.ts` |
| Frontend links, inbox, vault | `tests/*.test.ts` |
