# Deviations from docs/SPEC.md (v5.0)

DV-01 to DV-10 were recorded under v4.2 (`git show ab35bf4:docs/DEVIATIONS.md`) and still apply unless listed under "Closed".

| # | Date | Area | Deviation | Reason |
|---|---|---|---|---|
| DV-01 | 2026-12-22 | Frontend stack | The apps stay on Next 15.5.31; SPEC §2.4.2 says Next 16. So `proxy.ts` is `src/middleware.ts` (its name in Next 15), with the same content. Zod is resolved: every package uses 4.6.7. | A framework major upgrade during the build is a risk without a benefit for the demo. |
| DV-03 | 2026-12-22 | Frontend tests | The frontend's `node:test` files live in root `tests/` and run with `pnpm test:frontend`. | They import `../apps/...` by relative path. |
| DV-04 | 2026-12-22 | D-04 SD-JWT gate (§5.13) | **Own implementation** of §5.4–§5.6 in `packages/core/src/sdjwt/*` (jose for JWS). Gate result: G-06 (same code in Node, Chromium and WebKit through Playwright) was not run, because Playwright browsers are not installed yet, so the gate counts as failed under the decision rule. G-01..G-05, G-07 were not run separately. G-08 passes for `@sd-jwt/sd-jwt-vc` 0.25.1 (published 2026-11-24, docs name SD-JWT VC draft 23). The library is a dev dependency used only by `sdjwt.interop.test.ts` (TC-22). Both interop checks pass: the library decodes our credential, and it verifies our presentation with key binding required. No `it.fails` was needed. | Decision rule of §5.13. The own implementation is small and fully covered by TC-03..TC-16 and the vectors. |
| DV-05 | 2026-12-22 | S-PIN (§5.7.0) | Pinned **draft-ietf-oauth-status-list-22** (15 Dec 2026, RFC Editor queue). Every §5.7 item matches the draft: bits ∈ {1,2,4,8} (we use 2), LSB-first bit order, 0/1/2 = VALID/INVALID/SUSPENDED and 3 application-specific, JWT `typ` `statuslist+jwt`, `sub`/`iat`/`status_list` required and `exp`/`ttl` recommended (we always send both), referenced token `status.status_list.{idx,uri}`, ZLIB/DEFLATE at the highest level, media type `application/statuslist+jwt`. No spec change was needed. TC-23 inflates the draft's 1-bit and 2-bit `lst` examples and rebuilds the 2-bit one byte-for-byte. | — |
| DV-07 | 2026-12-22 | Versions | Pinned `hardhat` 3.24.0 instead of the bootstrap's 3.25.0 (which was 13 days old, below the 14-day rule of §2.4.1). Also pinned `viem` 2.58.10 and `@sd-jwt/sd-jwt-vc` 0.25.1 under the same rule. | §2.4.1. |
| DV-08 | 2026-12-22 | `status/token.ts` | Status list build/verify uses `node:zlib` (level 9), so it is exported only from the subpath `@proofpass/core/status/token`, not from the browser-safe root export. | The wallet never builds or verifies lists. `CompressionStream` cannot set level 9. |
| DV-09 | 2026-12-22 | Contract tests | §6.3 says `network.connect()`. Hardhat 3.24 still supports it but prints a deprecation warning (it recommends `network.create()`). Kept as specified. | Works. Revisit only if Hardhat removes it. |
| DV-10 | 2026-12-22 | `packages/chain` | Added `test/chain-client.ts` in `packages/contracts`. It runs `@proofpass/chain`'s reader and writer against the simulated chain. Revert errors are detected by walking the error chain and decoding custom errors with the registry ABI, because Hardhat's viem copy is a separate module instance and `instanceof` fails across it. | Real-chain coverage of §6.5 without Base Sepolia. |
| DV-11 | 2026-12-22 | §12.2 TC-28 | The spec text says a marksheet has "8 or 9" disclosures. §5.2 defines eight marksheet claims, one of them optional, so the tests assert **8, or 7** without `percentageOrCgpa`. | Internal spec conflict; the claim table of §5.2 is normative. |
| DV-12 | 2026-12-22 | §5.6 `deps` (V-05) | `issuerKind` is a function `(iss) => kind`, not a value, because `iss` is known only after step 4. When it is passed and returns nothing, the result is `ISSUER_NOT_REGISTERED`. When it is not passed, the step 5 evidence rule and step 11b are skipped (as the spec requires for old calls), so the platform must always pass it. `TEST` evidence is rejected unless `acceptTestEvidence` is exactly `true`. | Fail closed. |
| DV-13 | 2026-12-22 | Appendix B scripts | `lint` in `packages/*` and `apps/extension` is `prettier --check`, not `eslint`; `packages/core` builds with `tsconfig.build.json`. | Unchanged from v4.2. The root ESLint config has no TypeScript rules; `tsc` strict covers types. |
| DV-14 | 2026-12-22 | V-01 skeletons | `packages/attest` has no `fixtures`/`inspect` scripts and `apps/extension` has no `build` scripts yet. | Their files are created in V-20 and V-13. Until then the scripts would fail, and `build` would break the root `pnpm build`. |
| DV-15 | 2026-12-22 | Docs | `docs/FRONTEND_PLAN.md`, named by the spec and `CLAUDE.md`, is not in this repository. | Never imported with the frontend. The existing UI is the reference until it is added. |
| DV-16 | 2026-12-22 | §2.4.3, §15 step 2 (V-07) | The platform admin and issuer controller wallets were funded with **0.015** test ETH each, not ≥ 0.05. | Approved by the developer. At deploy time the maximum fee was 0.007 gwei: 100 transactions of 300,000 gas at ten times that fee cost 0.0021 ETH. Top up if Base Sepolia fees rise sharply. |
| DV-17 | 2026-12-22 | §2.4.3 (V-07) | The college issuer and the document bridge share one testnet controller key (`0xdd6818a9Adf8F15e7063dECec18800b3A8938E8a`). | Allowed by §2.4.3 for the demo. Production issuers each have their own. |
| DV-18 | 2026-12-22 | §6.4 step 2 (V-07) | `packages/contracts/deployments.json` has the extra fields `contractName`, `deployer`, `admin`, `controller` and `gitCommit`. `controller` is informational: the contract has no global controller role, and each controller is set by `registerIssuer`. | Requested by the developer. The fields of §6.4 are unchanged. |
| DV-19 | 2026-12-22 | §7 (`scripts/db-init*.sql`) | `pp_migrator` also gets `CREATE` on each database. | `drizzle-kit migrate` creates its bookkeeping schema `drizzle`. Runtime roles have no access to it. |
| DV-20 | 2026-12-22 | Appendix C, `docker-compose.yml` | The local Postgres container listens on **5433**, not 5432. | A Postgres installed on the developer's machine already uses 5432 and answered in place of the container. |
| DV-21 | 2026-12-22 | §14, §9.20 | `db:seed` and `key:generate` connect with the runtime role (`DATABASE_URL_ISSUER` / `DATABASE_URL_PLATFORM`), not with `pp_migrator`. | Fewer rights are enough, and the scripts reuse the server modules. Order of commands: migrate, `key:generate`, seed (the seed signs the first status list). |
| DV-22 | 2026-12-22 | §14 | `EXTENSION_ID` may be empty at startup until Phase 5. | The value comes from the extension's manifest key, which does not exist yet. |
| DV-23 | 2026-12-22 | §8.1.2 `POST /offers` | `DIRECT` and `PAPER` answer 400 `VALIDATION_FAILED` ("This way of sending is not available."). | Both are T2 and not built; §8.1.2 has no code for this case. |
| DV-24 | 2026-12-22 | §4.5 | `POST /offers/:id/preview` uses the `offer-nonce` limit. | The table has no row for `preview`; both are cheap reads by code. |
| DV-25 | 2026-12-22 | §8.2.3 `POST /admin/issuers` | A reverted transaction answers 502 `CHAIN_TX_REVERTED`; `CHAIN_UNAVAILABLE` is used when the RPC cannot be reached. | More exact; both codes are in §8.3 and both leave no row. |
| DV-27 | 2026-12-22 | §4.5 | `POST /requests/:id/decline` shares the `presentation` IP limit. | The table has no row for it. |
| DV-28 | 2026-12-22 | §9.20 | `register-demo-issuer.ts` restores the database row, without a transaction, when the same issuer is already onchain. | A recreated platform database must not need a second registration, which the contract would refuse. |
| DV-29 | 2026-12-22 | UI (§9.6, §9.9, §10.3) | Items that only worked with sample data are gone from the connected screens: the "Simulate" buttons, the quick demo links on `/wallet/scan`, "Load sample credentials", the issuer kind switcher and "Reference ID" on the credential page. The kind now comes from the server environment. The old sample modules in `apps/platform/src/lib` stay for the frontend unit tests and the hidden T2 screens. | No fake success (BUILD_PLAN §2). The APIs have no such data. |
| DV-30 | 2026-12-22 | §9.4 | The wallet username is a plain local label in IndexedDB, outside the encrypted vault. It is never sent. | The locked screen shows it before the passphrase is known. The design has this field; the spec does not. |
| DV-31 | 2026-12-22 | §9.4, §9.10 | The holder key is used only inside the `present` action of the wallet store, through `createPresentation` of core, instead of a general `signWithHolderKey`. | Smaller surface: no screen can ask for a signature over other data. |
| DV-32 | 2026-12-22 | §9.12, issuer credential page | The texts no longer say that suspend and revoke "are written to Base Sepolia". The row "Revocation anchored" shows only when there is an anchor transaction. | Status anchoring is not built yet, so the text would be false. |
| DV-33 | 2026-12-22 | §10.3 (V-16) | T2 routes show "This feature is not part of the demo yet." while `NEXT_PUBLIC_TIER2_ENABLED` is false. `/dev-ui/mocks` answers 404 outside mock mode. "Semester result" is hidden on the issue page because it needs a semester picker. | These screens have no API and would show sample data as if it were real. |
| DV-34 | 2026-12-22 | §4.3 rule 7, §12.4 | The E2E tests run against `next dev` on ports 3100 to 3102 with a local Hardhat chain, not against a production build. | `safeFetch` accepts `http://localhost` only outside production, and that rule stays. |
| DV-35 | 2026-12-22 | §10.3 `/admin/issuers/new` | The issuer kind choice has a fourth option, "Document Bridge". | The kind exists since v5.0 and the bridge must be registered in Phase 6. |
| DV-36 | 2026-12-22 | §9.13 | The wallet recognises the system verifier by its domain `extension.proofpass.invalid`, not by its id. | The id is random in every database. The domain is unique, and `.invalid` can never be registered or verified. |
| DV-37 | 2026-12-22 | UI (`/verify/api-keys`) | The column "Allowed policies" of the design is "Last used", and the dialog has no policy choice. | The API has no policies per key (§8.2.4); §9.25 lists "last used". |
| DV-38 | 2026-12-22 | UI (Demo Cinema) | "Simulate check result" and the mock links are gone; "Use my phone instead" is new; the two result texts are those of §9.25. | The page works on the real API now. Look and layout are unchanged. |
| DV-39 | 2026-12-22 | §2.4.2, §9.25 | `apps/partner` uses `@proofpass/core` (receipt check and API schemas). `tests/partner-key-safety.test.ts` checks the new files instead of the removed mock functions. | The receipt must be verified, and the same code must not be written twice. |
| DV-40 | 2026-12-22 | §9.14 | For a request of the extension the local record names the site on which it is used, next to "ProofPass Extension". | The verifier's domain is not a real one and would tell the holder nothing. |

## Closed

| # | Closed by |
|---|---|
| DV-02 | The patches P-1 to P-7 are part of the v5.0 text. |
| DV-06 | §5.6 step 2 of v5.0 accepts two parts (`jwt~kb`), as built. |
| DV-26 | Phase 5: `returnUrl`, `returnTo` and receipts are built (TP-41 to TP-44). |

## Still to record

| Item | When |
|---|---|
| Vercel client-IP header check (§4.5), with documentation link | Phase 3 |
| Live check of `unsobered.com` and `sulavineyards.com` from India (V-15). 22 Dec, `unsobered.com`: the gate is a Yes/No question and the button appears once; the complete flow is not tested there | 24 and 25 December |
| TA-05 (real Aadhaar QR) and TA-13 (real marksheet): pass, fail or not done | V-20 |
