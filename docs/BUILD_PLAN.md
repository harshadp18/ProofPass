# ProofPass: solo build plan (from V-07 to freeze)

You are Claude Code, building ProofPass with **one** developer. The teammate is not available, so you do the Dev A and the Dev B work. Speed matters: this is a hackathon MVP. Follow this file from top to bottom.

**Start:** 22 Dec 2026, about 19:40 IST. **Tonight's goal:** Phases 0 to 4. **Freeze:** 25 Dec, 18:00 IST.

---

## 1. Which source wins

| Question | Source that wins |
|---|---|
| How it **looks**: layout, colours, fonts, spacing, cards, glass, backdrops, icons, navigation, motion, screen order, wording of ordinary labels | **The frontend design** (section 3) |
| How it **works**: APIs, data shapes, database, crypto, checks, state machines, error codes | **`docs/SPEC.md` v5.0** |
| Text that makes a **security or privacy claim** (list in section 3.4) | **`docs/SPEC.md`**, placed inside the existing design |
| Order of work, which tests to write now, who owns what | **This file** (it replaces SPEC §13.1 to §13.3 where they differ) |

If the design shows data that the API does not return, keep the layout and leave out or relabel only that item. Never invent an API field to match a picture. Never change the design to match the spec's wording of a layout. Log each case in `docs/DEVIATIONS.md` in one line.

## 2. How to work

1. **Do not stop to ask questions** unless section 9 says stop. Make the smallest sensible choice, log it in `docs/DEVIATIONS.md`, and continue.
2. **Read before you code.** At the start of each phase read the SPEC sections listed for it, and nothing else. Do not read the whole SPEC.
3. **Reuse.** `packages/core`, `packages/chain` and the Zod schemas in `packages/core/src/api/*` already exist. Search them before writing any crypto, schema, type, hash or chain call. Route handlers must import these schemas, not copy them.
4. **Vertical slices.** Finish and run one endpoint before starting the next. Do not write ten untested files.
5. **Check after every slice:** typecheck the changed package. Run lint and the listed tests at the end of the phase.
6. **Three-attempt limit.** If the same error survives three different fixes, stop trying variations. Write down the cause, take the simplest path that keeps every rule in section 8, log it, and continue. If no such path exists, stop and report.
7. **No fake success.** No stub that returns success, no hard-coded `VERIFIED`, no `TODO` on a path that the demo uses, no skipped check. If something is unfinished, say so.
8. **No refactoring** of working code, no new abstractions, no dependency that is not in SPEC §2.4.2.
9. **Parallel work.** In Phases 1 to 3, if you can run subagents, use at most two: one for `apps/issuer`, one for `apps/platform`. They must not edit `packages/*`, root config or lockfiles. The main agent does those, runs the tests and makes every commit.
10. **Progress file.** Keep `docs/PROGRESS.md` up to date after every slice: phase, done, next step, known problems, commands to run. After a context reset, read `CLAUDE.md`, this file and `docs/PROGRESS.md`, then continue from "next step".
11. **Commit** after each phase as `phase-N: <summary>`, then push `main`. Before each commit check that no `.env*` file (except `*.example`) and no private key is staged. If a push is rejected, do not force it. Report it and keep working locally.

## 3. The UI is locked

### 3.1 Find the design first
The design is in the **frontend folder**. Look for a folder with `frontend` in its name, then `docs/design/` (mockups and `MAP.md`), then the screens already built in `apps/platform` and `apps/issuer`. `docs/FRONTEND_PLAN.md` is missing (DV-15); do not wait for it. Write down which folder you used. If you find no design folder, the built screens are the design.

### 3.2 Make an inventory: `docs/UI-INVENTORY.md`
One row for every page in the design and every route in SPEC §10.3 for tiers M1 to M4:

| Design file | Route | Status: BUILT / NOT BUILT / NO DESIGN | Phase that builds it |
|---|---|---|---|

- **BUILT:** connect it to the real API. Do not restyle it.
- **NOT BUILT, design exists:** build it to match the design file exactly.
- **NO DESIGN** (likely `/wallet/document`, `/wallet/ext-done`, the bridge portal, the extension button): build it only from existing components, tokens, page shell, card style and spacing. Pick the closest existing screen, name it in the inventory, and copy its structure. A person must not be able to tell which page came later.

### 3.3 Rules
- Do not edit `globals.css` tokens, fonts, backdrops, shared components' appearance or page shells. A shared component may get a new optional prop if old uses look the same.
- No new colour, font size, radius, shadow or icon set. No UI library.
- Every page needs its loading, empty, error and disabled states, in the existing style.
- Light mode only. Each page must work at 1440×900 and 390×844.
- T2 screens stay in the code. Hide their links with `isTier2Enabled()` (V-16).

### 3.4 Text that must match the SPEC word for word
- Verdict and document text, and the D-28 label "Document cryptographically authentic; holder biometric/OTP binding on roadmap" (§9.26, §9.27)
- "ProofPass Extension, for use on <site>" and "<site> did not ask for this proof and does not receive it." Never show "Verified domain" for the extension (§9.29.6)
- The consent list: what is shared, always shared, never shared (§9.10)
- Outcome words and error messages (§8.3, §9.11)

### 3.5 Proof that the design did not change
In Phase 0, with mock mode on, take screenshots of every BUILT page at both sizes into `.ui-baseline/` (add it to `.gitignore`). At the end of Phase 4 take them again with real data and **look at each pair**. Only the data may differ. Fix any other difference.

---

## 4. Tonight: Phases 0 to 4

The times are targets. If a phase runs late, continue in the same order; never skip ahead or drop a check from section 8.

### Phase 0: Setup and inventory (target 20:00)
1. `git fetch` and `git status`. Commit the V-07 work (`packages/contracts/deployments.json`, `ignition/deployments/`, docs). Push `main` and the tag `schemas-v50`.
2. Update `CLAUDE.md`: solo build, this file sets the order, V-07 is done, folder ownership no longer applies.
3. Save this file as `docs/BUILD_PLAN.md` if it is not there. Create `docs/PROGRESS.md` and `docs/TEST-DEBT.md`.
4. Do section 3.1, 3.2 and the baseline screenshots.
5. **Zod (DV-01):** core uses Zod 4 and the apps use Zod 3. Move the apps to core's version now. Fix type errors without changing any UI.
6. **Environment:** compare `.env`, `.env.bridge` and the `.example` files with SPEC §14. Generate missing **local** values with a crypto-safe generator and write them straight to the files: `CRON_SECRET`, `RATE_LIMIT_SECRET`, `ISSUER_KEY_ENCRYPTION_KEY` (a different one for the bridge), `BRIDGE_NONCE_SECRET`, `PARTNER_RESULT_SECRET`, `PLATFORM_RECEIPT_PRIVATE_JWK`, `SEED_*`. Never overwrite a value that exists. Never print a value. Local settings: `CHAIN_ID=84532`, `ALLOW_INSECURE_LOCALHOST=true`, `SESSION_COOKIE_SECURE=false`, `DEMO_MODE=true`, `STATUS_CACHE_SECONDS=0`, `STATUS_ANCHOR_REQUIRED=false`, `NEXT_PUBLIC_TIER2_ENABLED=false`.
7. Check that Docker Postgres runs and has `proofpass` and `proofpass_bridge`.

**Exit:** install, typecheck, lint and all existing tests pass. The inventory is written. Commit.

### Phase 1: Databases, login, shared server code (target 21:00)
**Read:** SPEC §4.2 to §4.6, §7.1, §7.2, §8.1.1, §8.2.1, §9.20, Phase 3. **Tasks:** V-08, V-17, V-22.

1. Drizzle schemas and migrations for both apps, exactly the DDL of §7. Include `attested_credentials` with only its listed columns, `verifiers.kind`, issuer kind `BRIDGE`, the new request columns and the corrected `audit_log` lists. Create T2 tables too, because later migrations cost more.
2. For both apps: `env.ts`, `server/http.ts` (error envelope, body limit, Origin check, CORS), `log.ts` (redaction), `auth.ts`, `audit.ts`, `rate-limit.ts`, `csp.ts`, `proxy.ts` (report-only CSP). Platform: `safe-fetch.ts`. Core: `common-passwords.ts`.
3. Login, logout and me routes.
4. Seeds from §9.20: college with five members, bridge, platform admin, `Acme Internships`, `Demo Cinema`, system verifier `ProofPass Extension`, 13 policies. The issuer rows come from the registration script in Phase 3.

**Exit:** migrate and seed succeed twice in a row on `proofpass` (both schemas) and `proofpass_bridge`. Login works in both apps. Tests TI-01, TI-16, TP-13, TP-27 pass. Commit.

### Phase 2: Issuer backend (target 21:50)
**Read:** SPEC §5.2 to §5.4, §5.7, §5.8, §5.9, §8.1.2, §8.1.4, §8.1.6, §8.1.7, §9.2, §9.3, §9.12, §7.3, Phase 4. **Tasks:** V-09 (kind gating), V-21 (issuer).

Build in this order:
1. `keys.ts` and `generate-key.ts`, `/.well-known/jwt-vc-issuer`
2. Status lists and `/status/:id`
3. `GET /members`, `POST /offers` (`DIGITAL` only; `DIRECT` and `PAPER` answer as T2), cancel
4. Wallet side: `preview`, `nonce`, `redeem`. The credential includes `ageOver18` and `ageOver21`, never the birth date
5. `GET /credentials`, `GET /credentials/:id`, `POST /credentials/:id/status`
6. `GET /keys`, demo reset, housekeeping `GET`, read-path expiry (§7.3)
7. `BRIDGE` answers 404 on `/offers` and `/members`; other kinds answer 404 on `/attest/*`

**Exit:** tests TI-02, TI-03, TI-06, TI-07, TI-13, TI-18 pass. Commit.

### Phase 3: Platform backend (target 23:00)
**Read:** SPEC §5.6, §5.10, §5.11, §6.5, §7.4, §8.2.2 to §8.2.5, §9.1, §9.8 to §9.12, Phase 5. **Tasks:** V-18, V-21 (platform).

Build in this order:
1. Issuer routes: resolve, admin list, preview, register, state. Scripts: `register-demo-issuer.ts`
2. Verifier admin: list, approve, suspend
3. Policies: list, single, validate
4. `POST/GET/cancel /verifier/requests` with session login (API keys come in Phase 5)
5. `GET /requests/:id`, `decline`
6. `verify-presentation.ts`: **every** step of §5.6 in order, then `POST /requests/:id/presentation` with the exact SQL of §9.11 (`VERIFYING` lock, 30 s, max 3 attempts)
7. Housekeeping, demo reset, `scripts/smoke.ts`

**Traps:**
- Always pass `issuerKind` and `acceptTestEvidence` into the core verifier. Without `issuerKind` the "may this issuer sign this type" check is skipped (DV-12). `acceptTestEvidence` is true only when `DEMO_MODE=true`.
- Look up the issuer in our database **before** any network call to its origin.
- A rejected presentation leaves the request `PENDING`. An unavailable service gives `UNABLE_TO_VERIFY` and returns to `PENDING`.
- A true signature with claim `false` is still `VERIFIED` (P-4). The caller must read the claim value.

**Chains:** integration and E2E tests use a local Hardhat node (`CHAIN_ID=31337`). The running dev app uses Base Sepolia. You may send **one** registration for `http://localhost:3001` (kind `COLLEGE`) on Base Sepolia with the testnet admin key. After that, do not drop the `proofpass` database or regenerate the college key, because the onchain key must keep matching. Any other onchain transaction needs my approval, except those named in Phases 5 to 8.

**Exit:** tests TP-01, TP-03 to TP-07, TP-09, TP-12, TP-14, TP-20, TP-23, TP-31, TP-35, TP-38 pass. `pnpm exec tsx scripts/smoke.ts --local` prints `VERIFIED`, then `REQUEST_ALREADY_USED`. Commit.

### Phase 4: Connect the UI, mocks off (target 23:55) → about 70%
**Read:** SPEC §9.4 to §9.6, §9.9 to §9.14, §10.3 to §10.7, Phase 6. **Tasks:** V-16.

Set `NEXT_PUBLIC_API_MOCK=false` and connect the screens in this order, testing each one in a browser before the next:
1. Wallet: create, unlock, lock
2. Open an offer link → add the credential → list → detail
3. Verifier: login → choose policy → request with QR and link → live result
4. Wallet: scan or paste link → consent → approve or decline → result
5. Issuer: login → dashboard → issue → credential detail → revoke, suspend, reinstate
6. Admin: issuers and verifiers
7. History
8. Any M1 page marked NOT BUILT in the inventory

Then do the screenshot comparison of section 3.5.

**Exit, all needed:**
- E2E tests TE-02, TE-03, TE-04, TE-05 pass with mocks off.
- You have run this once in a real browser: college issues → wallet receives → Acme requests `student-discount` → approve → VERIFIED → replay refused → college revokes → new request REJECTED as revoked.
- No console errors on these pages. No visual difference except data.

Commit, tag `m1-local`, push, and send the **final report** (section 10).

If Phase 4 passes and there is time left, start Phase 5. Do not start it if Phase 4 has an open failure.

---

## 5. Next days: Phases 5 to 8

### Phase 5: Extension and Demo Cinema (23 Dec, by 14:00) → about 82%
**Read:** SPEC §5.15, §8.2.6, §8.2.7, §9.25, §9.28, §9.29. **Tasks:** V-19, V-12, V-13, V-14, then V-15 by me.
- Order: receipts and JWKS → `/ext/*` routes → `returnTo` and `/wallet/ext-done` → API keys → partner page → extension.
- Extension: MV3, `permissions: ["storage"]` only, wallet opens with `chrome.tabs.create` in the same window, never `windows.create`. Flow state in `storage.session`. Default deny. No secret in the bundle. Only `unsobered` is active.
- Generate the manifest key pair. Keep the private part outside the repo and tell me its location. Set `EXTENSION_ID`.
- **Tests:** TP-40 to TP-44, TX-01, TX-03, TX-05, TX-06, TX-10, TX-11, TE-20, TE-22, TE-23.

### Phase 5b: First deployment (23 Dec, afternoon)
Deploy what works now to Neon and Vercel (SPEC §15). Finding deployment problems on 23 Dec is much cheaper than on 25 Dec. Allowed onchain: one registration for the deployed college origin. Run the smoke test against the live URLs. I will give you Neon and Vercel access; if I have not, go on to Phase 6 and remind me.

### Phase 6: Aadhaar QR (23 Dec evening to 24 Dec 11:00) → about 90%
**Read:** SPEC §5.14.1, §5.14.2, §5.14.5, §5.14.6, §8.1.9, §9.26, §9.17. **Tasks:** V-20 (Aadhaar), V-10, V-11.
- The test key and fixtures come from `gen-fixtures.ts`. **Trap:** for the tampered QR, change one byte of the decompressed body and compress it again. Changing a digit of the QR text gives `QR_CORRUPT`, not `TAMPERED_SIGNATURE`.
- The QR image is read in the browser and never uploaded. The server stores no name, state, birth date, hash or QR text, and logs none.
- If the UIDAI `.cer` files are not in the repo, continue with the test key and tell me. Never create a fake official certificate.
- Allowed onchain: one registration each for the local and the deployed bridge.
- **Tests:** TA-01 to TA-04, TA-07, TA-08, TI-24 to TI-27, TP-39, TE-24, TE-25.

### Phase 7: Marksheet PDF (24 Dec, 11:00 to 20:00) → about 95%
**Read:** SPEC §5.14.3, §5.14.4, §9.27. **Tasks:** V-20 (PDF), marksheet tab of V-11.
- **Trap:** look for a signature first. No signature gives `NO_SIGNATURE`, before any byte-range check.
- A valid chain is not enough: the signer must be on the allow-list (D-29).
- **Tests:** TA-09 to TA-12, TA-14 to TA-16, TE-26.
- **Cut line: 24 Dec, 23:00.** If it does not pass by then, hide the tab and list it in `docs/KNOWN-LIMITATIONS.md`.

### Phase 8: Fixes, final check, deploy → 100%
SPEC Phase 8, Phase 9 and §15. Clear `docs/TEST-DEBT.md` as far as time allows, security items first. Turn on the enforcing CSP and test every page; if it breaks something you cannot fix, go back to report-only and record it. Final deployment, README, tag `v1.0.0`. The scope is engineering, security, tests, documents and deployment (decision of the project owner, 23 December).

---

## 6. Fewer tests: what that means
- Write the tests named in each phase. They cover the paths that can fail silently.
- List every other SPEC test for that feature in `docs/TEST-DEBT.md` with its ID. Do not mark it as passed.
- All tests that pass today must still pass. Never delete, skip or loosen a test to get a green result.
- Skip Lighthouse, WebKit and coverage work until Phase 8.

## 7. How progress is counted
Report a phase's points only when its exit checks pass. These weights are an estimate, not from the SPEC.

| Part | Points |
|---|---|
| Built before today: core, contract, chain client, V-01 to V-07 | 25 |
| Built screens on mocks | 15 |
| Phase 0 and 1 | 7 |
| Phase 2 | 8 |
| Phase 3 | 10 |
| Phase 4 | 5 |
| **Tonight's goal** | **70** |
| Phase 5 and 5b | 12 |
| Phase 6 | 8 |
| Phase 7 | 5 |
| Phase 8 | 5 |

Also report delta tasks as a plain count, for example "15 of 22".

## 8. Never cut, whatever the time
1. Every check of §5.6: issuer signature, registry, key authorisation, issuer may sign this type, holder key proof, nonce, audience, validity, status, only requested claims.
2. The atomic `VERIFYING` lock and one-time use.
3. `safeFetch` for every request to an address that is not fixed in our code.
4. No personal data onchain. No raw Aadhaar data, document content or birth date in the platform database, bridge database or logs.
5. Wallet keys only inside the encrypted vault. Signing keys encrypted at rest.
6. Password hashing, session rules, Origin checks, exact-origin CORS, Zod validation on every input.
7. No secret in the repo, in logs, in `NEXT_PUBLIC_*` or in the extension.
8. No edit to `IssuerRegistry.sol`, no second contract deployment.
9. The labels "Test document" and D-28. We never claim that an uploader owns the document.

## 9. Stop and ask me only when
- a private key, password or real document would be exposed or committed
- a rule in section 8 cannot be kept
- something would delete data, rewrite git history, or need an onchain transaction not allowed above
- you need an account, a login, a payment or a file only I have. In that case, first finish all work that does not depend on it

## 10. Report after every phase (at most 25 lines)
1. Phase, commit hash, pushed or not
2. What works now, and how I can see it myself: exact commands, URLs, demo e-mail addresses. For passwords name the variable, never the value
3. Tests run: passed and failed, by ID. Say plainly if one fails
4. UI: pages connected, pages built, any difference from the design
5. New lines in `DEVIATIONS.md` and `TEST-DEBT.md`
6. Points out of 100, delta tasks out of 22, hours left until the freeze, main risk
7. What you need from me

Then continue with the next phase without waiting for a reply.
