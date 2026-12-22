# Security checks

Requirements of SPEC §11.1 and the tests that prove them (§12.3). `(T2)` marks a test of a feature that is not in this release. Where each test is, and its result, is in `TRACEABILITY.md`.

| ID | Requirement | Tests |
|---|---|---|
| S-01 | Only ES256 accepted for every JWT (credential, KB-JWT, PoP, status list); only `typ: dc+sd-jwt` for credentials. | TC-10 to TC-12, TC-21, TC-31 |
| S-02 | Issuer resolution only through registry + DB origin; outbound fetches only via safeFetch to registered origins. | TP-12, TP-13 |
| S-03 | Onchain issuer active and key authorised on every verification. | TP-08 to TP-10 |
| S-04 | Holder binding: KB-JWT verified with `cnf.jwk`; `sd_hash` checked. | TC-13, TC-15 |
| S-05 | Nonce and audience bound; one final result per request via the `VERIFYING` lock and guarded finalisation. | TP-05, TP-06, TP-14, TP-24, TP-25 |
| S-06 | Status checked on every verification; stale or unavailable status never yields VERIFIED. | TC-24, TP-07, TP-23 |
| S-07 | Policy checked server-side at request creation and wallet-side before consent; security checks not configurable. | TP-03, TE-08 |
| S-08 | No personal data onchain; IPs stored only as HMAC hashes; birth dates never leave the issuer (only `ageOver*` facts are issued). The platform knows the wallet email of the five demo students and which open request is for which of them; the link is removed when the request closes (DV-52). | TI-18, TP-20, TP-26; wallet-accounts.test.ts |
| S-09 | Secrets never logged; redacting logger. | TP-21, TI-25, logger unit test; both `security.test.ts` |
| S-10 | Offer and claim codes hashed; attempt limits and locks. | TI-04, TI-12 (T2) |
| S-11 | Wallet vault encrypted; private keys usable only while unlocked; auto-lock; tampered vault data rejected. | TE-01, TE-13, TE-14 |
| S-12 | Service worker never caches API responses or credentials. | TE-11 (T2) |
| S-13 | CSRF: Origin checks; SameSite=Lax cookies; CORS exact origins only. | TI-13, TP-40, origin-check unit test |
| S-14 | Rate limits per §4.5; body size limits; account lockout. | TP-19, TP-30, TI-26 |
| S-15 | Wallet accepts links only per §9.13 origin rules. | TE-07 |
| S-16 | Testnet-only private keys; separate secrets for deployer, platform admin, issuer controller, issuer key encryption, rate-limit HMAC, cron, bridge nonce HMAC, receipt signing. | Phase 8 secret scan, `env.ts` unit test |
| S-17 | Mock mode impossible in production. | `env.ts` unit test |
| S-18 | Nonce-based CSP enforced (D-15). | TE-16; `apps/platform/scripts/check-csp.mts` on every route |
| S-19 | Runtime database roles cannot run DDL or touch the other schema (D-17). | TI-16, TP-27 |
| S-20 | Admin and demo actions audited; demo reset guarded (§9.20). | TI-15, TI-23, TP-28, TP-29, TP-37 |
| S-21 | Sessions: new token per login, 30-min idle and 12-h absolute expiry. | TP-30 |
| S-22 | Verifier API keys: hashed at rest, shown once, Bearer accepted only on the three request endpoints, revocable, never logged; Bearer + cookie together rejected. | TP-34 |
| S-23 | Mailbox: the wallet derives the secret; the vault holds it and each server stores only a hash. In this release the link between member and wallet is made by the seed for the five demo students (DV-52). An offer opens only with its own code or with the mailbox secret of its member, and always needs the holder key. | TI-19, TI-20 (T2); inbox.test.ts, TE-32, TE-33 |
| S-24 | QR images (paper, request and Aadhaar) are decoded in the browser only; images are never uploaded or stored. | TE-19 (T2), TE-24; TE-31 (photo, PDF, paste) |
| S-25 | Bridge stores and logs no claim value, document content or document hash; `attested_credentials` has exactly the columns of §7.1. | TI-24, TI-25, TA-19 |
| S-26 | Document signature is verified before any field is parsed; nothing is minted unless the verdict is `CRYPTO_VERIFIED`. | TA-02, TA-03, TA-10, TE-25 |
| S-27 | PDF trust = pinned root **and** allow-listed signer; the signature covers the whole file. | TA-10, TA-12, TA-16; signer pin tests in `packages/attest/test` |
| S-28 | Test anchors load only with `DEMO_MODE=true`; `TEST` evidence is signed into the credential, shown everywhere, and rejected outside demo mode. | TA-08, TP-39, TE-24 |
| S-29 | An issuer can only use the credential types of its kind (step 11b). | TP-38 |
| S-30 | Attestation requires explicit consent, a fresh authenticated nonce and holder proof-of-possession. | TI-26 |
| S-31 | Extension: no secret in the bundle, `storage` permission only, named hosts only, no page-to-extension messaging. | TX-01, TX-02, TX-10 |
| S-32 | Extension flow bound by tab id, origin, path, `rid`, `state` and secret `nonce`; single finish; signed receipt checked; default deny. | TX-03 to TX-07, TX-12, TP-41; TX-13 (strict mode) |
| S-33 | Consent and badges never present the target site as a requester, partner or verifier. | TE-22 (asserts the consent and badge texts) |
| S-34 | Redirect return: `returnUrl` on the verified domain only, `state` bound to the browser, outcome fetched server-side and never read from the URL. | TP-44, TE-20 |
