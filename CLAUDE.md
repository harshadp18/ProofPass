# ProofPass — instructions for Claude Code

Authoritative spec: docs/SPEC.md (v5.0). **Order of work, tests to write and progress rules: docs/BUILD_PLAN.md** (solo build; it replaces SPEC §13.1 to §13.3 where they differ). Current state: docs/PROGRESS.md. Read the section for the current task before writing code. Design: docs/UI-INVENTORY.md.

## Rules
- Follow docs/SPEC.md exactly. Decisions in §0.3 are final. Record any unavoidable deviation in docs/DEVIATIONS.md.
- Tier order M1 → M2 → M3 → M4 (§1). M5 and T2 only by the cut rules in §13.2.
- Phases 0–2 are built. Do not rewrite them. All tests that pass at ab35bf4 must keep passing; packages/contracts and packages/chain are not edited.
- Never delete or restyle T2 screens; hide their links with isTier2Enabled().
- Keep docs/TRACEABILITY.md current; a feature is done only when its tests pass.
- Solo build: folder ownership (§13.1) does not apply.
- Work phase by phase (§13). Run the phase's exit checks before moving on. Commit as `phase-N: <summary>`.
- TypeScript strict. Validate every API input with the shared Zod schemas in packages/core/src/api.
- Never log or return secrets, nonces, offer/claim codes, credentials or presentations. Use server/log.ts.
- Never add a dependency not listed in SPEC §2.4.2.
- Bridge: never store, log or return document content beyond the minted credential. Never add a column to attested_credentials.
- Never commit a real document, QR code or certificate of a person. Fixtures come from gen-fixtures.ts only.
- Extension: permissions stay ["storage"]; no secret in the bundle; tabs only, never windows; default deny.
- Security checks (signature, holder binding, issuer trust, validity, status, one-time use) are never configurable.
- Never add inline scripts without the CSP nonce; never use dangerouslySetInnerHTML.
- Every new core function gets a unit test in the same change.

## Commands
- Install: pnpm install
- DB: docker compose up -d
- Core tests: pnpm --filter @proofpass/core test
- Contract tests: pnpm --filter @proofpass/contracts test
- Attestation tests: pnpm --filter @proofpass/attest test
- Extension: pnpm --filter @proofpass/extension test ; pnpm --filter @proofpass/extension build
- Integration: pnpm --filter @proofpass/issuer test:int ; pnpm --filter @proofpass/platform test:int
- E2E: pnpm --filter @proofpass/platform e2e
- Dev: pnpm dev (platform on :3000, College issuer on :3001, partner on :3002, and with .env.bridge the bridge on :3005; alone: pnpm --filter @proofpass/issuer dev:bridge); T2: dev:corp (:3003), dev:club (:3004)

## Task size
Do one endpoint, one screen or one core module per task, with its tests.

## Project-specific (this repo)
- Finished UI (`apps/*/src/app/**/page.tsx`, `apps/*/src/components/**`, `apps/*/public/**`): never restyle or refactor. Change or add only the views v5.0 names (§13.3); ask first for anything else.
- Windows PowerShell: chain with `;`, not `&&`. Frontend unit tests: pnpm test:frontend
- Vectors: `pnpm exec tsx scripts/gen-vectors.ts` only appends. The 24 v4.2 vectors and nine v1 policy rows are frozen (TC-29, TC-30).
- `verifySdJwtPresentation` callers on the platform must always pass `issuerKind` and `acceptTestEvidence` (DV-12).
- V-07 is done: the registry address is in packages/contracts/deployments.json. Never deploy a second contract. Other onchain transactions only as docs/BUILD_PLAN.md allows.
- Local env: root `.env` (platform, College, partner) and `.env.bridge`; `next.config.ts` loads the root file.
