# Progress

After a context reset: read `CLAUDE.md`, `docs/BUILD_PLAN.md` and this file, then continue from "Next step".

| Phase | Status |
|---|---|
| 0 Setup and inventory | done |
| 1 Databases, login, shared server code | done |
| 2 Issuer backend | done |
| 3 Platform backend | in progress |
| 4 Connect the UI | — |

**Next step:** Phase 3: issuer routes and `register-demo-issuer.ts`.

**Known problems:** none.

## Commands

- Database: `docker compose up -d`
- Baseline screenshots (mock mode): `pnpm --filter @proofpass/platform exec tsx scripts/ui-shots.mts`
- First set-up, in this order (repeat with `:bridge` for the issuer): `pnpm --filter @proofpass/issuer db:migrate` ; `pnpm --filter @proofpass/issuer key:generate` ; `pnpm --filter @proofpass/issuer db:seed` ; `pnpm --filter @proofpass/platform db:migrate` ; `pnpm --filter @proofpass/platform db:seed`
- Integration tests (own test databases, dev data is untouched): `pnpm --filter @proofpass/issuer test:int` ; `pnpm --filter @proofpass/platform test:int`
