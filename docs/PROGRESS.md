# Progress

After a context reset: read `CLAUDE.md`, `docs/BUILD_PLAN.md` and this file, then continue from "Next step".

| Phase | Status |
|---|---|
| 0 Setup and inventory | done |
| 1 Databases, login, shared server code | done |
| 2 Issuer backend | done |
| 3 Platform backend | done |
| 4 Connect the UI | done, tag `m1-local` |
| 5 Extension and Demo Cinema | done; V-15 (live site) is a test by the user |
| 5b First deployment | waits for the Neon and Vercel logins |
| 6 Aadhaar QR | done; seven official UIDAI certificates pinned; no real card tried (TA-05) |
| 7 Marksheet PDF | not started |

**Next step:** Phase 5b when the logins exist, then Phase 7 (marksheet part of V-20, V-10, V-11).

**Known problems:** none open. Fonts are self-hosted (`public/fonts`, `src/app/fonts.css`), so a build needs no download.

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
- Aadhaar test codes: `apps/platform/public/demo/aadhaar-*.png`. Create them again with `pnpm --filter @proofpass/attest fixtures` (needs the private test keys in `%USERPROFILE%\.proofpass`, DV-41).
- UIDAI certificates: `packages/attest/certs/uidai`, pinned in `src/trust/uidai.ts`; its README says how to add one. Never create one.
- Smoke test, with `pnpm dev` running: `pnpm exec tsx scripts/smoke.ts --local`. It starts only on an empty demo and empties it again.
- Empty the local demo (guarded routes; keys, members and accounts stay; 3 times an hour): `pnpm exec tsx scripts/demo-reset.ts` ; for the bridge add `--bridge-only`
- The platform tests start a Hardhat node on port 8546 and need the contract artifact: run `pnpm --filter @proofpass/contracts build` once after a fresh clone.

**Do not** drop the `proofpass` or `proofpass_bridge` database or create a new college or bridge key: the onchain keys must keep matching.
