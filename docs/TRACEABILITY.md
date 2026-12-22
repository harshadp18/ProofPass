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
| V-17 Shared server code | done | TI-01, TP-13; open: TI-23, TP-26, TP-30, TP-37 (TEST-DEBT) |
| V-22 Seeds | done | seed twice; 13 policies, system verifier; issuer rows come in Phase 3 |
| V-09 Kind gating | done | TI-27 |
| V-21 Housekeeping | done | TI-28; platform route built, TP-46 open (TEST-DEBT) |
| V-18 Verification | done | TP-04 to TP-07, TP-09, TP-12, TP-14, TP-23, TP-31, TP-35, TP-38, TP-39; smoke test on Base Sepolia |
| V-16 T2 flag | done | T2 links hidden, T2 routes closed (DV-33); screenshots compared at both sizes |
| V-19 Receipts, extension API, redirect | done | TP-34, TP-40 to TP-44 |
| V-12 Consent and return | done | TE-20, TE-22, `tests/return-to.test.ts` |
| V-13 Extension | done | TX-01, 03, 05, 06, 10, 11, TE-22, TE-23 |
| V-14 Demo Cinema | done | TE-20 |
| V-15 Live site | open | 22 Dec: on the live unsobered.com the button appears once in the gate (page load only). The complete flow there is tested by the user in Chrome |
| V-10 Bridge | in progress | Aadhaar part done: TI-24 to TI-27; TI-29 open (TEST-DEBT); marksheet route in Phase 7 |
| V-11 Add a document | in progress | Aadhaar part done: TE-24, TE-25; Marksheet choice in Phase 7 |
| V-20 Document checks | in progress | Aadhaar part done: TA-01 to TA-04, TA-07, TA-08; TA-05 not done, no UIDAI certificate pinned; marksheet in Phase 7 |

## Features

| Feature | Spec | Main files | Endpoints | Tests | Status | Limitation |
|---|---|---|---|---|---|---|
| F-01 | §9.1 | `platform/src/server/issuers.ts`, `verifiers.ts`, `app/admin/*` | §8.2.3 | TP-01, TP-28, TP-37, C-01, C-02 | in progress | Admin screens checked in a browser on the local chain (approve, suspend, reactivate, errors); TP-28, TP-37 open (TEST-DEBT) |
| F-02 | §9.2 | `issuer/scripts/generate-key.ts`, `issuer/src/server/keys.ts` | §8.1.6 | TI-09, TC-02 | in progress | TC-02 passes; no key script or metadata route |
| F-03 | §9.3 | `issuer/src/server/offers.ts`, `issue.ts`, `core/src/sdjwt/issue.ts`, `core/src/proof/pop.ts` | §8.1.2, §8.1.4 | TI-02 to TI-06, TC-03, TC-04, TC-21 | in progress | TE-02; "Send to wallet" and paper are T2; TI-05 open (TEST-DEBT) |
| F-04 | §9.4 | `platform/src/lib/wallet/vault.ts`, `store.ts` | — | TE-01, TE-13, TE-14, TE-15, TC-25 | in progress | TE-13, TE-14 pass; TE-01, TE-15 open (TEST-DEBT) |
| F-05 | §9.5 | `platform/src/lib/wallet/offers.ts`, `app/wallet/offer` | §8.1.4, §8.2.2 | TE-02, TE-17 | in progress | TE-02; TE-17 open (TEST-DEBT) |
| F-06 | §9.6 | `app/wallet/page.tsx`, `app/wallet/credentials/[id]` | — | TE-02 | done | TE-02 |
| F-07 | §9.7 | `platform/src/server/verifiers.ts`, `app/verify/signup`, `app/verify/domain` | §8.2.4 | TP-02 | deferred | T2; UI on mocks |
| F-08 | §9.8 | `core/src/policy/*`, `platform/src/server/policies.ts`, `PolicyPicker` | §8.2.4 | TC-19, TC-20, TP-03, TE-08 | done | TC-19, TC-20, TC-27, TC-29, TP-03, TE-08 pass |
| F-09 | §9.9 | `platform/src/server/requests.ts`, `app/verify/page.tsx`, `app/verify/requests/[id]` | §8.2.4 | TE-03, TP-17, TP-18 | in progress | TE-03; TP-18 open (TEST-DEBT) |
| F-10 | §9.10 | `platform/src/lib/wallet/present.ts`, `app/wallet/r/[requestId]` | §8.2.5 | TE-03, TE-06 | in progress | TE-03; TE-06 open (TEST-DEBT) |
| F-11 | §9.11 | `platform/src/server/verify-presentation.ts`, `core/src/sdjwt/verify.ts`, `ResultPanel` | §8.2.4, §8.2.5 | TC-05 to TC-16, TP-04 to TP-16, TP-19, TP-23 to TP-25, TP-31, TP-32, TP-38, TP-46, TE-04 | in progress | TE-04 and the TP tests of V-18; open TP tests are in TEST-DEBT |
| F-12 | §9.12 | `issuer/src/server/status-lists.ts`, `core/src/status/*` | §8.1.2, §8.1.6 | TC-17, TC-18, TC-23, TC-24, TI-07, TP-07, TE-05 | done | TE-05, TI-07, TP-07; no onchain anchor yet |
| F-13 | §9.13 | `platform/src/lib/wallet/links.ts`, `VerifierBadge` | §8.2.2 | TE-07 | done | TE-07 passes |
| F-14 | §9.14 | `platform/src/lib/wallet/receipts.ts`, `inbox.ts`, `app/wallet/activity` | — | TE-12, TE-21 | in progress | History works; TE-12 open (TEST-DEBT); Inbox is T2 |
| F-15 | §9.15 | `app/verify/history`, `HistoryTable` | §8.2.4 | TP-33 | deferred | T2; UI on mocks |
| F-16 | §9.16 | `issuer/src/server/docs.ts`, `pdf.ts`, `issuer/src/app/d/[docId]`, `app/wallet/paper`, `Scanner` | §8.1.5 | TI-11, TI-12, TI-14, TE-09, TE-19 | deferred | T2; UI on mocks |
| F-17 | §9.17 | `ResultPanel` | §8.2.4 | TE-03, TE-24 | done | |
| F-18 | §9.18 | `app/manifest.ts`, `public/sw.js`, `InstallGuide` | — | TE-11 | deferred | T2 |
| F-19 | §9.19 | `issuer/src/server/keys.ts`, `issuer/src/app/keys` | §8.1.3 | TI-10, TP-10, C-05 to C-08, C-14 | deferred | T2; contract tests pass; no issuer `/keys` page in the repository |
| F-20 | §9.20 | `*/src/db/seed.ts`, `*/src/server/demo.ts` | §8.1.7, §8.2.3 | TI-15, TP-29 | not started | Policy rows ready in core |
| F-21 | §9.21 | `core/src/vct.ts`, `issuer/src/server/offers.ts` | §8.1.2 | TE-10 | deferred | T2; type and policy in core done |
| F-22 | §9.22 | `issuer/src/server/status-lists.ts`, `packages/chain/src/registry-write.ts` | — | TI-08, TP-22, C-09 | deferred | T2; contract and chain writer done (C-09) |
| F-23 | §9.23 | `core/src/vct.ts`, `core/src/policy/seeds.ts`, `issuer/src/server/kinds.ts`, `members.ts`, seeds | §8.1.2, §8.2.2, §8.2.3 | TC-03, TC-26, TC-27, TI-17, TI-18, TP-35, TP-36 | in progress | TC-03, TC-26, TC-27 pass; Corp and Club are T2 |
| F-24 | §9.24 | `issuer/src/server/inbox.ts`, `offers.ts`, `platform/src/lib/wallet/inbox.ts`, `app/wallet/activity`, issuer `app/issue` | §8.1.4, §8.1.8 | TI-19 to TI-22, TE-18 | deferred | T2; link proof in core done |
| F-25 | §9.25 | `platform/src/server/api-keys.ts`, `app/verify/api-keys`, `apps/partner/*` | §8.2.4 | TP-34, TE-20 | done | TP-34, TE-20 pass |
| F-26 | §9.26, §5.14.2 | `attest/src/aadhaar/*`, `issuer/src/server/attest.ts`, `app/wallet/document` | §8.1.9 | TA-01 to TA-08, TA-17, TA-19, TI-24 to TI-27, TI-29, TP-39, TE-24, TE-25 | in progress | Works with the test key. No UIDAI certificate is pinned, so a real Aadhaar gets the amber result; TA-05, TA-06, TA-17, TA-19, TI-29 open |
| F-27 | §9.27, §5.14.3 | `attest/src/marksheet/*`, `issuer/src/server/attest.ts` | §8.1.9 | TA-09 to TA-16, TA-20, TI-26, TE-26 | in progress | Type, policies and API schemas only (TC-28); needs V-10, V-11, V-20 |
| F-28 | §9.28, §5.15 | `core/src/receipt.ts`, `platform/src/server/receipts.ts`, `apps/partner/src/lib/proofpass.ts` | §8.2.4, §8.2.5, §8.2.7 | TC-31, TP-42, TP-44, TE-20 | done | TC-31, TP-42, TP-44, TE-20 pass |
| F-29 | §9.29 | `apps/extension/*`, `platform/src/server/extension.ts`, `core/src/ext/sites.ts` | §8.2.6 | TX-01 to TX-12, TP-40 to TP-43, TP-45, TE-22, TE-23 | in progress | TX-01, 03, 05, 06, 10, 11, TP-40 to TP-43, TE-22, TE-23 pass; the live site (V-15) is not tested; open: TEST-DEBT |
| F-30 | §9.27.1, §9.29.6 | `apps/extension/src/adapters/sula.ts`, `attest/src/signed-qr.ts` | §8.1.9 | TA-18, TE-27 | not started | M5; second `EXT_SITES` row is added with it |

## Security requirements (§11.1)

| ID | Requirement | Tests | Status | Note |
|---|---|---|---|---|
| S-01 | Only ES256 accepted for every JWT (credential, KB-JWT, PoP, status list); only `typ: dc+sd-jwt` for credentials. | TC-10 to TC-12, TC-21, TC-31 | done |  |
| S-02 | Issuer resolution only through registry + DB origin; outbound fetches only via safeFetch to registered origins. | TP-12, TP-13 | not started |  |
| S-03 | Onchain issuer active and key authorised on every verification. | TP-08 to TP-10 | in progress | core and contract parts pass |
| S-04 | Holder binding: KB-JWT verified with `cnf.jwk`; `sd_hash` checked. | TC-13, TC-15 | done |  |
| S-05 | Nonce and audience bound; one final result per request via the `VERIFYING` lock and guarded finalisation. | TP-05, TP-06, TP-14, TP-24, TP-25 | not started |  |
| S-06 | Status checked on every verification; stale or unavailable status never yields VERIFIED. | TC-24, TP-07, TP-23 | in progress | TC-24 passes |
| S-07 | Policy checked server-side at request creation and wallet-side before consent; security checks not configurable. | TP-03, TE-08 | done | TP-03, TE-08 pass |
| S-08 | No personal data onchain; no holder identifiers or mailbox values on the platform; IPs stored only as HMAC hashes; birth dates never leave the issuer (only `ageOver*` facts are issued). | TI-18, TP-20, TP-26 | not started |  |
| S-09 | Secrets never logged; redacting logger. | TP-21, TI-25, logger unit test | in progress | TI-25 passes; TP-21 and the logger test are open |
| S-10 | Offer and claim codes hashed; attempt limits and locks. | TI-04, TI-12 (T2) | not started |  |
| S-11 | Wallet vault encrypted; private keys usable only while unlocked; auto-lock; tampered vault data rejected. | TE-01, TE-13, TE-14 | in progress | TE-13, TE-14 pass; TE-01 open (TEST-DEBT) |
| S-12 | Service worker never caches API responses or credentials. | TE-11 (T2) | not started |  |
| S-13 | CSRF: Origin checks; SameSite=Lax cookies; CORS exact origins only. | TI-13, TP-40, origin-check unit test | not started |  |
| S-14 | Rate limits per §4.5; body size limits; account lockout. | TP-19, TP-30, TI-26 | in progress | JSON limit in TI-26 passes; TP-19, TP-30 open |
| S-15 | Wallet accepts links only per §9.13 origin rules. | TE-07 | done | TE-07 passes |
| S-16 | Testnet-only private keys; separate secrets for deployer, platform admin, issuer controller, issuer key encryption, rate-limit HMAC, cron, bridge nonce HMAC, receipt signing. | Phase 8 secret scan, `env.ts` unit test | not started |  |
| S-17 | Mock mode impossible in production. | `env.ts` unit test | not started |  |
| S-18 | Nonce-based CSP enforced (D-15). | TE-16 | not started |  |
| S-19 | Runtime database roles cannot run DDL or touch the other schema (D-17). | TI-16, TP-27 | not started |  |
| S-20 | Admin and demo actions audited; demo reset guarded (§9.20). | TI-15, TI-23, TP-28, TP-29, TP-37 | not started |  |
| S-21 | Sessions: new token per login, 30-min idle and 12-h absolute expiry. | TP-30 | not started |  |
| S-22 | Verifier API keys: hashed at rest, shown once, Bearer accepted only on the three request endpoints, revocable, never logged; Bearer + cookie together rejected. | TP-34 | done | TP-34 passes |
| S-23 | Mailbox: secret only in the vault; issuer stores its hash; linking requires a proof from a holder key the issuer issued to; DIRECT offers redeemable only with the member's mailbox secret and holder PoP. | TI-19, TI-20 (T2) | not started |  |
| S-24 | QR images (paper, request and Aadhaar) are decoded in the browser only; images are never uploaded or stored. | TE-19 (T2), TE-24 | in progress | TE-24 passes; TE-19 is T2 |
| S-25 | Bridge stores and logs no claim value, document content or document hash; `attested_credentials` has exactly the columns of §7.1. | TI-24, TI-25, TA-19 | in progress | TI-24, TI-25 pass; TA-19 open |
| S-26 | Document signature is verified before any field is parsed; nothing is minted unless the verdict is `CRYPTO_VERIFIED`. | TA-02, TA-03, TA-10, TE-25 | in progress | TA-02, TA-03, TE-25 pass; TA-10 comes with the marksheet |
| S-27 | PDF trust = pinned root **and** allow-listed signer; the signature covers the whole file. | TA-10, TA-12, TA-16 | not started |  |
| S-28 | Test anchors load only with `DEMO_MODE=true`; `TEST` evidence is signed into the credential, shown everywhere, and rejected outside demo mode. | TA-08, TP-39, TE-24 | done | TC-30, TA-08, TP-39, TE-24 pass |
| S-29 | An issuer can only use the credential types of its kind (step 11b). | TP-38 | in progress | TC-30 passes (step 11b) |
| S-30 | Attestation requires explicit consent, a fresh authenticated nonce and holder proof-of-possession. | TI-26 | in progress | Aadhaar route: TI-26 passes; marksheet route in Phase 7 |
| S-31 | Extension: no secret in the bundle, `storage` permission only, named hosts only, no page-to-extension messaging. | TX-01, TX-02, TX-10 | done | TX-01, TX-10 pass; TX-02 asserted in TE-22 |
| S-32 | Extension flow bound by tab id, origin, path, `rid`, `state` and secret `nonce`; single finish; signed receipt checked; default deny. | TX-03 to TX-07, TX-12, TP-41 | in progress | TX-03, TX-05, TX-06, TP-41 pass; TX-12 open (TEST-DEBT) |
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
| Frontend links, inbox, vault | `tests/*.test.ts` |
