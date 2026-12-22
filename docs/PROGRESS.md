# Progress

After a context reset: read `CLAUDE.md`, `docs/BUILD_PLAN.md` and this file, then continue from "Next step".

| Phase | Status |
|---|---|
| 0 Setup and inventory | done |
| 1 Databases, login, shared server code | done |
| 2 Issuer backend | done |
| 3 Platform backend | done |
| 4 Connect the UI | done, tag `m1-local` |
| 5 Extension and Demo Cinema | not started |

**Next step:** Phase 5 (BUILD_PLAN §5): receipts and JWKS (V-19), then the `/ext/*` routes.

**Known problems:** none open. `next build` downloads Google fonts and failed once on a network error; a second run passed. Repeat the build if a deployment fails this way.

## Commands

- Database: `docker compose up -d`
- M1 flow in a browser with screenshots, with `pnpm dev` running (Base Sepolia, sends no transaction), in `apps/platform`: `node --env-file=../../.env --import tsx scripts/ui-shots.mts`
- E2E tests (own servers, local chain, test database; not together with the platform `test:int`): `pnpm --filter @proofpass/platform e2e`
- First set-up, in this order (repeat with `:bridge` for the issuer): `pnpm --filter @proofpass/issuer db:migrate` ; `pnpm --filter @proofpass/issuer key:generate` ; `pnpm --filter @proofpass/issuer db:seed` ; `pnpm --filter @proofpass/platform db:migrate` ; `pnpm --filter @proofpass/platform db:seed`
- Integration tests (own test databases, dev data is untouched): `pnpm --filter @proofpass/issuer test:int` ; `pnpm --filter @proofpass/platform test:int`
- Register the college (done once on Base Sepolia, tx `0x182e10cd102f8ffa6f473bd18a52b6f5db04ebecae011bf6c546c17801eba51d`; a repeat sends nothing): `pnpm --filter @proofpass/platform register:issuer --origin http://localhost:3001 --name "Demo College of Engineering" --kind COLLEGE`
- Smoke test, with `pnpm dev` running: `pnpm exec tsx scripts/smoke.ts --local`
- The platform tests start a Hardhat node on port 8546 and need the contract artifact: run `pnpm --filter @proofpass/contracts build` once after a fresh clone.

**Do not** drop the `proofpass` database or create a new college key: the onchain key must keep matching.
