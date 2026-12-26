# Progress

After a context reset: read `CLAUDE.md`, `docs/BUILD_PLAN.md` and this file, then continue from "Next step".

| Phase | Status |
|---|---|
| 0 Setup and inventory | done |
| 1 Databases, login, shared server code | done |
| 2 Issuer backend | done |
| 3 Platform backend | done |
| 4 Connect the UI | done, tag `m1-local` |
| 5 Extension and Demo Cinema | done; V-15 (live site) passed by the user |
| 5b First deployment | done, live since 22 December |
| 6 Aadhaar QR | done; seven official UIDAI certificates pinned; a real card passed (TA-05, by the user) |
| 7 Marksheet PDF | done with the demo board; the class 12 layout of DigiLocker is supported (TA-13: to be confirmed with the genuine file) |
| 8 Fixes and release `v1.0.0` | done, 23 December |
| 8.1 `v1.0.1`: DigiLocker class 12 marksheet, two pinned intermediate certificates | done, 23 December |
| 8.2 Brand link to the main page, "Sign out" in the wallet (DV-62) | done, 24 December |
| 8.3 One login page, sign-up everywhere, live links only, DigiLocker documents, marksheet pictures, extension without a build (DV-63 to DV-67) | done, 24 December |
| 8.4 Signed PDFs: four signature formats, offline store of authorities, signers by organisation, "Signed document", layouts by position, clear message for pictures (DV-68 to DV-72) | done with invented files, live since 24 December (bridge and platform); no genuine file was checked |
| 8.5 Round 2: NeGD as signer, SafeScrypt authorities, dates of the signature, licences, kind of a PDF recognised in the wallet (DV-73, DV-74) | done, live since 24 December, 21:01 IST (bridge and platform); two genuine class 12 files pass locally |
| 8.6 Pictures: text recognised on the device for an unverified card, never a credential (DV-75) | done, live since 24 December, 22:12 IST (bridge and platform); measured with two genuine class 12 files drawn as clean pictures, no phone photo tried |
| 8.7 Round 3, part A: 13 more authorities in the offline store (DV-76) | done, live since 25 December, 00:06 IST (bridge and platform) |
| 8.8 Round 3, part B: every PDF of DigiLocker gives a credential, licence and degree layouts, policy `signed-document-check` (DV-77) | done, live since 25 December, 00:06 IST (bridge and platform). Licence and degree: invented files only |
| 8.9 Round 3, part C: forwarded PDFs, copies that were saved again, "Is this your document?", names compared on the device (DV-78) | done, live since 25 December, 00:06 IST (bridge and platform) |
| 8.10 Round 3, part D: photos are straightened before they are read, always a card, "Verify with the original PDF" (DV-79) | done, live since 25 December, 00:58 IST (bridge and platform). Measured with two genuine class 12 files drawn as 24 phone-like pictures; no photo from a real phone tried |
| 8.11 Login forms start empty: the unlock page no longer fills in the stored wallet name (it came back after Backspace); browser autofill is off on every login and sign-up form of the platform and the issuers; the tabs of the wallet's log in and sign up start empty (TE-57) | done, live since 25 December, 03:05 IST (platform, college, bridge) |
| 9.1 Wallet sync, phase 1: tables, API, limits and switch (DV-80) | done on the branch `wallet-sync`, 26 December; not on `main`, not deployed, switch off |
| 9.2 Wallet sync, phase 2: keys, sync and several accounts in one browser; sessions renewed up to 12 hours (DV-80) | done on the branch `wallet-sync`, 26 December; not on `main`, not deployed, switch off |
| 9.3 Wallet sync, phase 3: one login form for every account, "Turn on sync" for an existing wallet, "Use another account", "Remove this wallet from this browser", change of passphrase in Settings, state of the sync (DV-80, TE-60) | done on the branch `wallet-sync`, 26 December; not on `main`, not deployed, switch off |
| 9.4 A page reload does not lock the wallet; hidden tabs lock after 5 minutes; `pnpm dev` starts the bridge too (DV-81, TE-61) | done on the branch `wallet-sync`, 26 December; not on `main`, not deployed. It does not depend on the switch |
| 9.5 Texts that tell a synced wallet from one that is only on this device; "Remove from this device" and "Delete wallet everywhere" (DV-80, TE-60) | done on the branch `wallet-sync`, 26 December; not on `main`, not deployed. With the switch off the texts are as before |
| 9.6 Two-device tests with real credentials in Chromium and WebKit; privacy, threat and limitation documents (DV-80, TE-58, TE-59) | 26 December. **The full browser suite was not completed in one green run:** the last run with sync off had 63 passed, 1 failed (TE-24, the page stayed on "Checking wallet status…" after a lock; the cause is fixed in `WalletShell.tsx`) and 9 not run after it; it was never run in full with sync on. The project owner accepted the release without it |

**Wallet sync, for the release:** (1) Roll back with the switch, not with an old deployment: set `NEXT_PUBLIC_WALLET_SYNC_ENABLED` to `false` and deploy again. A deployment from before 9.2 can't open the storage of a browser that has used the new one. (2) Offline, a wallet opens only while the wallet page is already loaded; pages are not stored for offline use (decision of the project owner, 26 December). (3) The screens of 9.3 for several accounts are there with the switch off too; only the sync is switched. (4) To try it locally: `$env:NEXT_PUBLIC_WALLET_SYNC_ENABLED = "true"; pnpm dev:platform`. E2E tests with sync: `$env:E2E_WALLET_SYNC = "true"; pnpm --filter @proofpass/platform e2e wallet-`.

**Next step:** the project owner checks genuine DigiLocker files of each kind (TA-13): put them in `private-samples/` (ignored by git) and run `pnpm --filter @proofpass/attest inspect`. It prints the format, signer, chain and result of each file and no value of a document. The files themselves stay private.

**Known problems:** none open in the code. On the development network, an open connection to Vercel sometimes goes dead. Chrome notices it after 20 seconds (`ERR_HTTP2_PING_FAILED` in its network log of 25 December), connects again and goes on; two live extension tests ran out of time because of it and passed when repeated. If a live page seems to hang, wait 20 seconds or use another network. About 120 requests in a row from one address make Vercel ask scripts such as `curl` for a browser check (403) for some time; browsers are not affected. Fonts are self-hosted (`public/fonts`, `src/app/fonts.css`), so a build needs no download.

## Live (Neon Singapore, Vercel `sin1`)

| App | URL | Login |
|---|---|---|
| Platform and wallet | https://proofpass-platform.vercel.app | `admin@`, `recruiter@`, `cinema@demo.proofpass`; wallets `student001@` to `student005@demo.proofpass` |
| College | https://proofpass-college-demo.vercel.app | `college-admin@demo.proofpass` |
| Document Bridge | https://proofpass-bridge.vercel.app | `bridge-admin@demo.proofpass` |
| Demo Cinema | https://democinema-proofpass.vercel.app | — |

- Access codes for sign-up: `ADMIN_SIGNUP_SECRET` in `platform.env`, `ISSUER_SIGNUP_SECRET` in `college.env` and `bridge.env`, in the same folder. An empty value closes the sign-up.
- The passwords are the `SEED_*` variables in `%USERPROFILE%\.proofpass\prod\platform.env`, `college.env` and `bridge.env`. They differ from the local ones. Back up this folder: the signing keys in the database cannot be opened without it.
- Registered on Base Sepolia: college `0xbb5a797f4b73f9b1cb396624d4e2324b2ddb1c63e2d9eeb5648d84b91c1223c4`, bridge `0xa5600da5613c38641e269be05a74c47f807b043c72209b4a54ed0fee65cd0a0a`.
- Deploy the committed files: `pnpm exec tsx scripts/prod.ts deploy [platform|college|bridge|partner]`; changed variables: `env`, then `push`, before that.
- A change of the credential types or policies in `packages/core` needs a deployment of **all four** apps: Demo Cinema checks the answers of the platform with the same schemas.
- To go back before 8.5: `vercel rollback dpl_8qHMaKmQw8XrCkGsKB1CTMBsHHZc` (platform), then `vercel rollback dpl_7ZT6ZcmKdPnzVuhFAyTPmeRfoGHH` (bridge), each with `--scope team_uNXwZVrW7G7Z9GyuhWvu6a49`.
- To go back before 8.6 (keeps 8.5): `vercel rollback dpl_Cxsm8ooYJ2T5Z83g3masxmFqmstv` (platform), then `vercel rollback dpl_5ssMFeY2r5jDbXxaqnBp8zDqtNDy` (bridge), with the same `--scope`.
- To go back before round 3 (keeps 8.6): `vercel rollback dpl_DfmQvN8Ss5W8xyhZLrY9rnb9RiQq` (platform), then `vercel rollback dpl_G89AtxVNL3JXZmGKAPC9rfbPPYt5` (bridge), with the same `--scope`. The policy row `signed-document-check` can stay: nothing older uses it.
- To go back before 8.10 (keeps 8.7 to 8.9): `vercel rollback dpl_DHNb2T1tY1JDEG5gukgYiuXNgUnp` (platform), then `vercel rollback dpl_5E4NXdMUu9VrQqECWkZAZrozeZkw` (bridge), with the same `--scope`.
- To go back before 8.11 (keeps 8.10): `vercel rollback dpl_3ZYYNxVPNBDm4QA9oPRAGuE5Xtjh` (platform), `vercel rollback dpl_7Dp3g69nW1XjtPsLncyoZJgdn3jL` (bridge), with the same `--scope`; the college as listed by `vercel ls proofpass-college-demo`.
- To switch off only the text recognition: `NEXT_PUBLIC_IMAGE_SCAN_ENABLED` to `false` in the platform project, then deploy the platform again.
- To go back before 8.4: `vercel rollback dpl_A3Rr9iiWcBvJvGVBGReAZZvT8hsW` (bridge) and `vercel rollback dpl_3N2uRJBFjaqrXUkzskirXwAbiXXu` (platform), each with `--scope team_uNXwZVrW7G7Z9GyuhWvu6a49`; the platform first. Migration `0002` can stay: it only allows one more type.
- Commands against Neon need the resolver on this network: `node --import ./scripts/neon-dns.mjs --env-file=<file in .proofpass/prod> ...`
- Smoke test: `$p = "$env:USERPROFILE/.proofpass/prod"; node --env-file=$p/college.env --env-file=$p/platform.env --import tsx scripts/smoke.ts --platform https://proofpass-platform.vercel.app --issuer https://proofpass-college-demo.vercel.app`
- Wallets of the demo students: open `/wallet/setup`, enter the wallet email as "Username" and the value of `SEED_STUDENT_PASSWORD` (in `students.env`) as "Passphrase". Each student needs an own browser profile, or "Switch account or reset" on the unlock page in between (it deletes the wallet of the former student).
- Live tests in real browsers (they issue demo credentials; reset the demo afterwards): `cd apps/platform; node --env-file=$p/college.env --env-file=$p/platform.env ./node_modules/@playwright/test/cli.js test -c playwright.live.config.ts`
- Every route of the live apps without policy violations: `cd apps/platform; node --env-file=$p/college.env --env-file=$p/platform.env --import tsx scripts/check-csp.mts https://proofpass-platform.vercel.app https://proofpass-college-demo.vercel.app https://proofpass-bridge.vercel.app https://democinema-proofpass.vercel.app`
- Extension for the live platform: `cd apps/extension; node --env-file=$p/extension.env build.mjs dist-live`, then load `apps/extension/dist-live`.

## Commands

- Database: `docker compose up -d`
- Screenshots of the M1 flow (E2E servers, nothing reaches the demo database): `$env:UI_SHOTS = "../../.ui-baseline/live"; pnpm --filter @proofpass/platform e2e ui-shots`
- E2E tests (own servers, local chain, test database; not together with the platform `test:int`): `pnpm --filter @proofpass/platform e2e`
- First set-up, in this order (repeat with `:bridge` for the issuer): `pnpm --filter @proofpass/issuer db:migrate` ; `pnpm --filter @proofpass/issuer key:generate` ; `pnpm --filter @proofpass/issuer db:seed` ; `pnpm --filter @proofpass/platform db:migrate` ; `pnpm --filter @proofpass/platform db:seed`
- Integration tests (own test databases, dev data is untouched): `pnpm --filter @proofpass/issuer test:int` ; `pnpm --filter @proofpass/platform test:int`
- Register the college (done once on Base Sepolia, tx `0x182e10cd102f8ffa6f473bd18a52b6f5db04ebecae011bf6c546c17801eba51d`; a repeat sends nothing): `pnpm --filter @proofpass/platform register:issuer --origin http://localhost:3001 --name "Demo College of Engineering" --kind COLLEGE`
- Extension: `pnpm --filter @proofpass/extension build`, then load `apps/extension/dist` in Chrome (steps in `apps/extension/README.md`). The id is `EXTENSION_ID` in `.env`; the private key of the manifest is outside the repository, in `%USERPROFILE%\.proofpass\extension-key.pem`.
- Demo Cinema on http://localhost:3002: `pnpm --filter @proofpass/partner dev` (part of `pnpm dev`)
- Document Bridge on http://localhost:3005 (needed for http://localhost:3000/wallet/document): `pnpm --filter @proofpass/issuer dev:bridge`. It is registered on Base Sepolia (tx `0xe1f5e9178cdb6e37ba939b2bd728a2639013c4c8ae1f19c4b13aa33695271ce5`); a repeat sends nothing.
- Test documents: `apps/platform/public/demo/` (Aadhaar codes and marksheets). Create them again with `pnpm --filter @proofpass/attest fixtures` (needs the private test keys in `%USERPROFILE%\.proofpass`, DV-41).
- Authorities for signed PDFs: `pnpm --filter @proofpass/attest cca-store [folder]` builds the offline store again; `packages/attest/certs/intermediates/README.md` lists what is found and what is missing.
- UIDAI certificates: `packages/attest/certs/uidai`, pinned in `src/trust/uidai.ts`; its README says how to add one. Never create one.
- Smoke test, with `pnpm dev` running: `pnpm exec tsx scripts/smoke.ts --local`. It starts only on an empty demo and empties it again.
- Empty the local demo (guarded routes; keys, members and accounts stay; 3 times an hour): `pnpm exec tsx scripts/demo-reset.ts` ; for the bridge add `--bridge-only`
- The platform tests start a Hardhat node on port 8546 and need the contract artifact: run `pnpm --filter @proofpass/contracts build` once after a fresh clone.

**Do not** drop the `proofpass` or `proofpass_bridge` database or create a new college or bridge key: the onchain keys must keep matching.
