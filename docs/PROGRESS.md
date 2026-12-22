# Progress

After a context reset: read `CLAUDE.md`, `docs/BUILD_PLAN.md` and this file, then continue from "Next step".

| Phase | Status |
|---|---|
| 0 Setup and inventory | done |
| 1 Databases, login, shared server code | in progress |
| 2 Issuer backend | — |
| 3 Platform backend | — |
| 4 Connect the UI | — |

**Next step:** Phase 1: Drizzle schemas and migrations.

**Known problems:** none.

## Commands

- Database: `docker compose up -d`
- Baseline screenshots (mock mode): `pnpm --filter @proofpass/platform exec tsx scripts/ui-shots.mts`
