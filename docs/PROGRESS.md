# Progress

After a context reset: read `CLAUDE.md`, `docs/BUILD_PLAN.md` and this file, then continue from "Next step".

| Phase | Status |
|---|---|
| 0 Setup and inventory | done |
| 1 Databases, login, shared server code | done |
| 2 Issuer backend | done |
| 3 Platform backend | done |
| 4 Connect the UI | in progress |

**Next step:** Phase 4: API clients in both apps, then the wallet vault.

**Known problems:** none.

## Commands

- Database: `docker compose up -d`
- Baseline screenshots (mock mode): `pnpm --filter @proofpass/platform exec tsx scripts/ui-shots.mts`
- First set-up, in this order (repeat with `:bridge` for the issuer): `pnpm --filter @proofpass/issuer db:migrate` ; `pnpm --filter @proofpass/issuer key:generate` ; `pnpm --filter @proofpass/issuer db:seed` ; `pnpm --filter @proofpass/platform db:migrate` ; `pnpm --filter @proofpass/platform db:seed`
- Integration tests (own test databases, dev data is untouched): `pnpm --filter @proofpass/issuer test:int` ; `pnpm --filter @proofpass/platform test:int`
- Register the college (done once on Base Sepolia, tx `0x182e10cd102f8ffa6f473bd18a52b6f5db04ebecae011bf6c546c17801eba51d`; a repeat sends nothing): `pnpm --filter @proofpass/platform register:issuer --origin http://localhost:3001 --name "Demo College of Engineering" --kind COLLEGE`
- Smoke test, with `pnpm dev` running: `pnpm exec tsx scripts/smoke.ts --local`
- The platform tests start a Hardhat node on port 8546 and need the contract artifact: run `pnpm --filter @proofpass/contracts build` once after a fresh clone.

**Do not** drop the `proofpass` database or create a new college key: the onchain key must keep matching.
